import { describe, expect, it } from 'vitest'
import { getPatternPrefilter } from '../src/prefilter'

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
  })
})
