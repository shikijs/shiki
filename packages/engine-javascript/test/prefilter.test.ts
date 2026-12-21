import { describe, expect, it } from 'vitest'
import { getPatternPrefilter } from '../src/prefilter'
import { JavaScriptScanner } from '../src/scanner'
import { createJavaScriptEngineString } from '../src/string'

describe('getPatternPrefilter', () => {
  it('identifies exact literals', () => {
    const pf = getPatternPrefilter(/\}/dgv)
    expect(pf.exactLiteral).toBe('}')
    expect(pf.startLiteral).toBe('}')
    expect(pf.cnf).toEqual([
      ['}'],
    ])

    const pf2 = getPatternPrefilter(/=>/dgv)
    expect(pf2.exactLiteral).toBe('=>')
    expect(pf2.startLiteral).toBe('=>')

    const pf3 = getPatternPrefilter(/\.\.\./dgv)
    expect(pf3.exactLiteral).toBe('...')
  })

  it('extracts startLiteral after lookbehinds and anchors', () => {
    const pf = getPatternPrefilter(/(?<![$_\p{Alpha}\p{Nd}])(?:(?<=\.\.\.)|(?<!\.))(return)(?![$_\p{Alpha}\p{Nd}])/dgv)
    expect(pf.exactLiteral).toBeNull()
    expect(pf.startLiteral).toBe('return')
    expect(pf.cnf).toEqual([
      ['return'],
    ])
  })

  it('extracts conjunction of required literals including positive lookahead', () => {
    const pf = getPatternPrefilter(/a?\s*(?==\s*(?:function|=>))/dgv)
    expect(pf.cnf).toEqual([
      ['='],
      ['function', '=>'],
    ])
  })

  it('ignores lookbehinds and negative lookaheads', () => {
    const pf = getPatternPrefilter(/(?<=foo)(?!bar)baz/dgv)
    expect(pf.startLiteral).toBe('baz')
    expect(pf.cnf).toEqual([
      ['baz'],
    ])
  })

  it('extracts common literal across alternation branches', () => {
    const pf = getPatternPrefilter(/(foo.*=>|bar.*=>)/dgv)
    expect(pf.cnf).toEqual([
      ['=>'],
    ])
    expect(pf.startLiteral).toBeNull()
  })

  it('extracts ASCII digit mask for numeric patterns', () => {
    const pf = getPatternPrefilter(/(?<!\$)(?:\b\d[0-9_]*|\B\.\d+)/dgv)
    expect(pf.hasAnyMask).toBe(true)
    expect(pf.anyMask1).toBe(0x03FF0000)
  })

  it('handles case-insensitive patterns safely', () => {
    const pf = getPatternPrefilter(/Function/dgiv)
    expect(pf.ignoreCase).toBe(true)
    expect(pf.exactLiteral).toBe('function')
    expect(pf.startLiteral).toBe('function')

    // Case-insensitive character class folds A-Z into a-z mask
    const pfClass = getPatternPrefilter(/[A-Z]/dgiv)
    expect(pfClass.hasAnyMask).toBe(true)
    expect(pfClass.anyMask3).toBe(0x07FFFFFE)
    expect(pfClass.anyMaskAsciiOnly).toBe(true)

    // Non-ASCII literal under ignoreCase is excluded from ASCII fast path
    const pfUnicode = getPatternPrefilter(/café/dgiv)
    expect(pfUnicode.exactLiteral).toBeNull()
    expect(pfUnicode.cnf).toEqual([])
  })

  it('handles character class escapes, ranges, and v-flag set operations', () => {
    const pfEsc = getPatternPrefilter(/[\r\f\v\t\n]/dgv)
    expect(pfEsc.hasAnyMask).toBe(true)
    expect(pfEsc.cnf).toEqual([
      ['\r', '\f', '\v', '\t', '\n'],
    ])

    const pfDigitClass = getPatternPrefilter(/[\da]/dgv)
    expect(pfDigitClass.hasAnyMask).toBe(true)
    expect(pfDigitClass.anyMask1).toBe(0x03FF0000)

    const pfSmallRange = getPatternPrefilter(/[a-c]/dgv)
    expect(pfSmallRange.cnf).toEqual([
      ['a', 'b', 'c'],
    ])

    const pfWideRange = getPatternPrefilter(/[a-z]/dgv)
    expect(pfWideRange.hasAnyMask).toBe(true)
    expect(pfWideRange.cnf).toEqual([])

    const pfNested = getPatternPrefilter(/[[a-z]--[c-e]]/dgv)
    expect(pfNested.hasAnyMask).toBe(false)

    const pfIntersect = getPatternPrefilter(/[[a-f]&&[d-z]]/dgv)
    expect(pfIntersect.hasAnyMask).toBe(false)

    const pfNonAsciiClass = getPatternPrefilter(/[aé]/dgv)
    expect(pfNonAsciiClass.hasAnyMask).toBe(false)

    const pfNonAsciiEsc = getPatternPrefilter(/[a\u00E9]/dgv)
    expect(pfNonAsciiEsc.hasAnyMask).toBe(false)

    const pfClassWord = getPatternPrefilter(/[\w\-]/dgv)
    expect(pfClassWord.hasAnyMask).toBe(false)

    const pfEscEndRange = getPatternPrefilter(/[\u0030-\u0035]/dgv)
    expect(pfEscEndRange.hasAnyMask).toBe(false)

    // Escaped range start, escaped range end, and both escaped (#1382)
    const re = (pattern: string): RegExp => new RegExp(pattern, 'dgv')

    const pfEscStart = getPatternPrefilter(re('[\\>-z]'))
    // Covers 61 chars (charCodes 62..122, > 36 bits) so anyMask is skipped rather than incomplete
    expect(pfEscStart.hasAnyMask).toBe(false)
    expect(pfEscStart.cnf).toEqual([])

    const pfEscBoth = getPatternPrefilter(re('[\\)-\\/]'))
    expect(pfEscBoth.hasAnyMask).toBe(true)
    // Includes ',' (44 -> bit 12 of anyMask1), '*' (42), '+' (43), '.' (46)
    expect(pfEscBoth.anyMask1 & (1 << (44 - 32))).not.toBe(0)
    expect(pfEscBoth.anyMask1 & (1 << (42 - 32))).not.toBe(0)
    expect(pfEscBoth.anyMask1 & (1 << (46 - 32))).not.toBe(0)

    const pfEscDashRange = getPatternPrefilter(re('[\\--\\<]'))
    expect(pfEscDashRange.hasAnyMask).toBe(true)
    // Includes '0' (48 -> bit 16 of anyMask1) and ';' (59 -> bit 27 of anyMask1)
    expect(pfEscDashRange.anyMask1 & (1 << (48 - 32))).not.toBe(0)
    expect(pfEscDashRange.anyMask1 & (1 << (59 - 32))).not.toBe(0)

    const pfEscSmallRange = getPatternPrefilter(re('[\\)-,]'))
    expect(pfEscSmallRange.cnf).toEqual([
      [')', '*', '+', ','],
    ])

    const pfEscEnd = getPatternPrefilter(re('[!-\\/]'))
    expect(pfEscEnd.hasAnyMask).toBe(true)
    expect(pfEscEnd.anyMask1 & (1 << (44 - 32))).not.toBe(0)

    const pfControlRange = getPatternPrefilter(re('[\\t-\\r]'))
    expect(pfControlRange.cnf).toEqual([
      ['\t', '\n', '\v', '\f', '\r'],
    ])

    // `\b` inside a character class is backspace (0x08), not literal 'b'
    const pfBackspace = getPatternPrefilter(re('[\\b]'))
    expect(pfBackspace.cnf).toEqual([
      ['\b'],
    ])
    expect(pfBackspace.anyMask0).toBe(1 << 8)
    expect(pfBackspace.anyMask3).toBe(0)

    // Escaped literal followed by v-flag `--` subtraction bails cleanly
    const pfEscThenSubtract = getPatternPrefilter(re('[\\---a]'))
    expect(pfEscThenSubtract.hasAnyMask).toBe(false)

    // Unescaped start with `\u` range end bails cleanly
    const pfUnicodeEnd = getPatternPrefilter(re('[a-\\u007A]'))
    expect(pfUnicodeEnd.hasAnyMask).toBe(false)

    // Scanner with prefiltering enabled (>3 patterns) matches chars inside escaped ranges
    const escapedRangeScanner = new JavaScriptScanner(
      [
        re('[\\>-z]'),
        re('[\\)-\\/]'),
        /x/dgv,
        /y/dgv,
      ],
      {
        regexConstructor: p => new RegExp(p, 'dgv'),
      },
    )
    expect(
      escapedRangeScanner.findNextMatchSync(createJavaScriptEngineString('Year'), 0, 0),
    ).toEqual({
      index: 0,
      captureIndices: [
        { start: 0, end: 1, length: 1 },
      ],
    })
    expect(
      escapedRangeScanner.findNextMatchSync(createJavaScriptEngineString(','), 0, 0),
    ).toEqual({
      index: 1,
      captureIndices: [
        { start: 0, end: 1, length: 1 },
      ],
    })
  })

  it('tokenizes bibtex and crystal grammars accurately with prefiltering (#1382)', async () => {
    const { createHighlighterCoreSync } = await import('../../core/src/index')
    const { createJavaScriptRegexEngine } = await import('../src/engine-compile')
    const [{ default: bibtex }, { default: crystal }] = await Promise.all([
      import('@shikijs/langs/bibtex'),
      import('@shikijs/langs/crystal'),
    ])

    const engine = createJavaScriptRegexEngine()
    const highlighter = createHighlighterCoreSync({
      engine,
      langs: [bibtex, crystal],
      themes: [],
    })

    try {
      const bib = highlighter.getLanguage('bibtex')
      const bibHeader = bib.tokenizeLine('@Inproceedings{key,', null, 0)
      expect(
        bibHeader.tokens.map(t => [
          '@Inproceedings{key,'.slice(t.startIndex, t.endIndex),
          t.scopes.at(-1),
        ]),
      ).toEqual([
        ['@', 'punctuation.definition.keyword.bibtex'],
        ['Inproceedings', 'keyword.other.entry-type.bibtex'],
        ['{', 'punctuation.section.entry.begin.bibtex'],
        ['key', 'entity.name.type.entry-key.bibtex'],
        [',', 'meta.entry.braces.bibtex'],
      ])

      const bibField = bib.tokenizeLine('  Year = {2006},', bibHeader.ruleStack, 0)
      expect(
        bibField.tokens.some(t =>
          '  Year = {2006},'.slice(t.startIndex, t.endIndex) === 'Year'
          && t.scopes.at(-1) === 'support.function.key.bibtex',
        ),
      ).toBe(true)

      const cr = highlighter.getLanguage('crystal')
      let state = null
      let propertyTokens: Array<[string, string | undefined]> = []
      for (const line of ['struct User', '  property name, age', 'end']) {
        const res = cr.tokenizeLine(line, state, 0)
        state = res.ruleStack
        if (line.includes('property')) {
          propertyTokens = res.tokens.map(t => [
            line.slice(t.startIndex, t.endIndex),
            t.scopes.at(-1),
          ])
        }
      }
      expect(propertyTokens).toContainEqual(['name', 'variable.other.crystal'])
    }
    finally {
      highlighter.dispose()
    }
  })

  it('handles escapes, unicode properties, named groups, and quantifiers', () => {
    const pfHex = getPatternPrefilter(/\x41\u0042\u{43}\r\f\v\t\n/dgv)
    expect(pfHex.exactLiteral).toBe('ABC\r\f\v\t\n')

    const pfControl = getPatternPrefilter(/\cAfoo/dgv)
    expect(pfControl.cnf).toEqual([
      ['foo'],
    ])

    const pfNamed = getPatternPrefilter(/(?<word>hello)\k<word>/dgv)
    expect(pfNamed.startLiteral).toBe('hello')

    // Multi-digit backreferences (\10) must consume all trailing digits cleanly
    const pfMultiBackref = getPatternPrefilter(
      /(?:(a)|(b)|(c)|(d)|(e)|(f)|(g)|(h)|(i))?(?=(\s+))\10(?:bar|baz\10)/dgv,
    )
    expect(pfMultiBackref.cnf).toEqual([
      ['bar', 'baz'],
    ])
    expect(pfMultiBackref.reqMask1).toBe(0)

    // Octal escapes (\0, \077) consume trailing octal digits without leaking literals
    const octalPattern = `${new TextDecoder().decode(new Uint8Array([92, 48, 55, 55]))}(?:bar|baz)`
    const pfOctalEscape = getPatternPrefilter(
      new RegExp(octalPattern, 'dg'),
    )
    expect(pfOctalEscape.cnf).toEqual([
      ['bar', 'baz'],
    ])
    expect(pfOctalEscape.reqMask1).toBe(0)

    const pfNullEscape = getPatternPrefilter(/\0(?:bar|baz)/dg)
    expect(pfNullEscape.cnf).toEqual([
      ['bar', 'baz'],
    ])

    const backrefScanner = new JavaScriptScanner(
      [
        /(?:(a)|(b)|(c)|(d)|(e)|(f)|(g)|(h)|(i))?(?=(\s+))\10(?:foo|bar\10)/dgv,
        /x/dgv,
        /y/dgv,
        /z/dgv,
      ],
      {
        regexConstructor: p => new RegExp(p, 'dgv'),
      },
    )
    expect(
      backrefScanner.findNextMatchSync(createJavaScriptEngineString('  foo'), 0, 0),
    ).toMatchObject({
      index: 0,
    })

    const pfDigit = getPatternPrefilter(/\d+/dgv)
    expect(pfDigit.hasAnyMask).toBe(true)
    expect(pfDigit.anyMask1).toBe(0x03FF0000)

    const pfLower = getPatternPrefilter(/\p{Lower}+/dgv)
    expect(pfLower.hasAnyMask).toBe(true)
    expect(pfLower.anyMask3).toBe(0x07FFFFFE)

    const pfUpper = getPatternPrefilter(/\p{Upper}+/dgv)
    expect(pfUpper.hasAnyMask).toBe(true)
    expect(pfUpper.anyMask2).toBe(0x07FFFFFE)

    const pfAHex = getPatternPrefilter(/\p{AHex}+/dgv)
    expect(pfAHex.hasAnyMask).toBe(true)

    const pfNd = getPatternPrefilter(/\p{Nd}+/dgv)
    expect(pfNd.hasAnyMask).toBe(true)
    expect(pfNd.anyMask1).toBe(0x03FF0000)

    // Quantifiers {0,2} (optional) vs {2,4}? (required)
    const pfOptBrace = getPatternPrefilter(/a{0,2}bc{2,4}?/dgv)
    expect(pfOptBrace.cnf).toEqual([
      ['bc'],
    ])

    // Many alternation branches (>6) fall back cleanly
    const pfManyAlt = getPatternPrefilter(/(aa|bb|cc|dd|ee|ff|gg)/dgv)
    expect(pfManyAlt.cnf).toEqual([])

    // Subsumption in mergeCNF (shorter then longer literal)
    const pfSub = getPatternPrefilter(/foo.*foobar/dgv)
    expect(pfSub.cnf).toEqual([
      ['foobar'],
    ])

    // Alternation combining anyClass from literal branch and digit-class branch
    const pfNumAlt = getPatternPrefilter(/(?:0x[0-9a-f]+|\d+)/dgv)
    expect(pfNumAlt.hasAnyMask).toBe(true)

    // pickBestAny selects narrower ASCII class in a sequence ([a-z] 26 bits vs [0-9] 10 bits)
    const pfPickAny = getPatternPrefilter(/[a-z]\d/dgv)
    expect(pfPickAny.hasAnyMask).toBe(true)
    expect(pfPickAny.anyMask1).toBe(0x03FF0000)

    // bestClause selects higher-scoring clause inside alternation branches
    const pfBestClause = getPatternPrefilter(/(a.*hello|b.*world)/dgv)
    expect(pfBestClause.cnf).toEqual([
      ['hello', 'world'],
    ])
  })
})

describe('javaScriptScanner edge cases', () => {
  it('throws when regexConstructor is omitted', () => {
    expect(() => new JavaScriptScanner(['a'])).toThrow('regexConstructor')
  })

  it('handles forgiving mode and cached errors', () => {
    const cache = new Map<string, RegExp | Error>()
    const badCtor = (p: string): RegExp => {
      if (p === 'bad')
        throw new Error('bad pattern')
      return new RegExp(p, 'dgv')
    }

    const forgiving = new JavaScriptScanner(['bad', 'ok'], {
      forgiving: true,
      cache,
      regexConstructor: badCtor,
    })
    expect(forgiving.regexps[0]).toBeNull()
    expect(forgiving.findNextMatchSync(createJavaScriptEngineString('ok'), 0, 0)).toMatchObject({ index: 1 })

    // Reusing cache with cached Error
    const forgivingAgain = new JavaScriptScanner(['bad', 'ok'], {
      forgiving: true,
      cache,
      regexConstructor: badCtor,
    })
    expect(forgivingAgain.regexps[0]).toBeNull()

    expect(() => new JavaScriptScanner(['bad'], {
      forgiving: false,
      cache,
      regexConstructor: badCtor,
    })).toThrow('bad pattern')

    expect(() => new JavaScriptScanner(['bad'], {
      forgiving: false,
      regexConstructor: badCtor,
    })).toThrow('bad pattern')
  })

  it('matches exact literals after startPosition and handles optional capture groups', () => {
    const scanner = new JavaScriptScanner(['=>', ';', '(a)|(b)', 'z'], {
      regexConstructor: p => new RegExp(p, 'dgv'),
    })
    const str = createJavaScriptEngineString('  => b ;')
    // Exact literal not at startPosition
    expect(scanner.findNextMatchSync(str, 0, 0)).toEqual({
      index: 0,
      captureIndices: [
        { start: 2, end: 4, length: 2 },
      ],
    })
    // Optional capture group with unmatched branch (indice == null)
    expect(scanner.findNextMatchSync(str, 4, 0)).toEqual({
      index: 2,
      captureIndices: [
        { start: 5, end: 6, length: 1 },
        { start: 4294967295, end: 4294967295, length: 0 },
        { start: 5, end: 6, length: 1 },
      ],
    })
    // Exact literal at startPosition
    expect(scanner.findNextMatchSync(str, 7, 0)).toEqual({
      index: 1,
      captureIndices: [
        { start: 7, end: 8, length: 1 },
      ],
    })
  })

  it('unwraps pure lazy EmulatedRegExp wrappers and handles forgiving exec errors', () => {
    class MockLazyRegExp extends RegExp {
      rawOptions = { lazyCompile: true }
    }
    class ThrowingRegExp extends RegExp {
      override exec(): RegExpExecArray | null {
        throw new Error('exec boom')
      }
    }
    const scanner = new JavaScriptScanner(
      [
        new MockLazyRegExp('f.o', 'dgv'),
        new ThrowingRegExp('b.r', 'dgv'),
        /baz/dgv,
        /qux/dgv,
      ],
      {
        forgiving: true,
        regexConstructor: p => new RegExp(p, 'dgv'),
      },
    )
    const str = createJavaScriptEngineString('bar foo baz')
    expect(scanner.findNextMatchSync(str, 0, 0)).toMatchObject({
      index: 0,
      captureIndices: [
        { start: 4, end: 7, length: 3 },
      ],
    })

    const strictScanner = new JavaScriptScanner(
      [
        new ThrowingRegExp('b.r', 'dgv'),
        /a/dgv,
        /b/dgv,
        /c/dgv,
      ],
      {
        forgiving: false,
        regexConstructor: p => new RegExp(p, 'dgv'),
      },
    )
    expect(() => strictScanner.findNextMatchSync(createJavaScriptEngineString('bar'), 0, 0)).toThrow('exec boom')
  })
})
