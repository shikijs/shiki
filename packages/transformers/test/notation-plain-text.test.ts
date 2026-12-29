import type { Element, ElementContent, Root } from 'hast'
import { codeToHast, codeToHtml } from 'shiki'
import { describe, expect, it } from 'vitest'
import {
  transformerNotationDiff,
  transformerNotationErrorLevel,
  transformerNotationFocus,
  transformerNotationFold,
  transformerNotationHighlight,
  transformerNotationMap,
  transformerNotationWordHighlight,
  transformerRemoveNotationEscape,
} from '../src'
import { parseComments } from '../src/shared/parse-comments'

function extractText(node: ElementContent): string {
  if (node.type === 'text')
    return node.value
  if (node.type === 'element')
    return node.children.map(extractText).join('')
  return ''
}

function getHastLines(root: Root): { classes: string[], text: string, childCount: number }[] {
  const pre = root.children[0] as Element
  const code = pre.children[0] as Element
  return code.children
    .filter((child): child is Element => child.type === 'element')
    .map((line) => {
      const className = line.properties?.class
      const classes = Array.isArray(className)
        ? className.map(String)
        : typeof className === 'string'
          ? className.split(/\s+/).filter(Boolean)
          : []
      return {
        classes,
        text: line.children.map(extractText).join(''),
        childCount: line.children.length,
      }
    })
}

const PLAIN_LANGS = ['text', 'plaintext', 'txt', 'plain'] as const

describe('notation transformers in plain text', () => {
  it('applies diff notations with a comment prefix and strips separator whitespace', async () => {
    const lines = getHastLines(await codeToHast('<Sidebar collapsible="icon" variant="sidebar"> // [!code --]\n<Sidebar collapsible="icon" variant="inset">  // [!code ++]\nbaz', {
      lang: 'txt',
      theme: 'github-dark',
      transformers: [
        transformerNotationDiff(),
      ],
    }))

    expect(lines).toHaveLength(3)
    expect(lines[0].classes).toEqual(['line', 'diff', 'remove'])
    expect(lines[0].text).toBe('<Sidebar collapsible="icon" variant="sidebar">')
    expect(lines[1].classes).toEqual(['line', 'diff', 'add'])
    expect(lines[1].text).toBe('<Sidebar collapsible="icon" variant="inset">')
    expect(lines[2].classes).toEqual(['line'])
    expect(lines[2].text).toBe('baz')
  })

  it('applies diff notations without a comment prefix', async () => {
    const lines = getHastLines(await codeToHast('foo [!code --]\nbar [!code ++]', {
      lang: 'txt',
      theme: 'github-dark',
      transformers: [
        transformerNotationDiff(),
      ],
    }))

    expect(lines[0].classes).toEqual(['line', 'diff', 'remove'])
    expect(lines[0].text).toBe('foo')
    expect(lines[1].classes).toEqual(['line', 'diff', 'add'])
    expect(lines[1].text).toBe('bar')
  })

  it.each(PLAIN_LANGS)('works with `%s` language', async (lang) => {
    const lines = getHastLines(await codeToHast('foo [!code --]', {
      lang,
      theme: 'github-dark',
      transformers: [
        transformerNotationDiff(),
      ],
    }))

    expect(lines[0].classes).toEqual(['line', 'diff', 'remove'])
    expect(lines[0].text).toBe('foo')
  })

  it('works with `ansi` (both uncolored and colored lines) and `theme: "none"`', async () => {
    const ansiLines = getHastLines(await codeToHast('plain // [!code --]\n\x1B[31mred\x1B[0m // [!code ++]\n\x1B[32mgreen [!code highlight]\x1B[0m', {
      lang: 'ansi',
      theme: 'github-dark',
      transformers: [
        transformerNotationDiff(),
        transformerNotationHighlight(),
      ],
    }))

    expect(ansiLines[0].classes).toEqual(['line', 'diff', 'remove'])
    expect(ansiLines[0].text).toBe('plain')
    expect(ansiLines[1].classes).toEqual(['line', 'diff', 'add'])
    expect(ansiLines[1].text).toBe('red')
    expect(ansiLines[2].classes).toEqual(['line', 'highlighted'])
    expect(ansiLines[2].text).toBe('green')

    const noneThemeLines = getHastLines(await codeToHast('const a = 1 // [!code --]', {
      lang: 'js',
      theme: 'none',
      transformers: [
        transformerNotationDiff(),
      ],
    }))

    expect(noneThemeLines[0].classes).toEqual(['line', 'diff', 'remove'])
    expect(noneThemeLines[0].text).toBe('const a = 1')

    const allNoneDualThemes = getHastLines(await codeToHast('const a = 1 // [!code --]', {
      lang: 'js',
      themes: {
        light: 'none',
        dark: 'none',
      },
      transformers: [
        transformerNotationDiff(),
      ],
    }))

    expect(allNoneDualThemes[0].classes).toEqual(['line', 'diff', 'remove'])
    expect(allNoneDualThemes[0].text).toBe('const a = 1')

    const mixedDualThemes = getHastLines(await codeToHast('<div>[!code ++]</div>', {
      lang: 'html',
      themes: {
        light: 'none',
        dark: 'github-dark',
      },
      transformers: [
        transformerNotationDiff(),
      ],
    }))

    expect(mixedDualThemes[0].classes).toEqual(['line'])
    expect(mixedDualThemes[0].text).toBe('<div>[!code ++]</div>')
  })

  it('supports all line comment prefixes and trailing block comments', async () => {
    for (const prefix of ['//', '#', ';', ';;', '%', '%%', '--']) {
      const lines = getHastLines(await codeToHast(`foo ${prefix} [!code --]`, {
        lang: 'txt',
        theme: 'github-dark',
        transformers: [
          transformerNotationDiff(),
        ],
      }))

      expect(lines[0].classes, prefix).toEqual(['line', 'diff', 'remove'])
      expect(lines[0].text, prefix).toBe('foo')
    }

    for (const line of [
      'foo /* [!code --] */',
      'foo /* [!code --] */  ',
      'foo <!-- [!code --] -->',
      'foo <!-- [!code --] -->  ',
    ]) {
      const lines = getHastLines(await codeToHast(line, {
        lang: 'txt',
        theme: 'github-dark',
        transformers: [
          transformerNotationDiff(),
        ],
      }))

      expect(lines[0].classes, line).toEqual(['line', 'diff', 'remove'])
      expect(lines[0].text, line).toBe('foo')
    }
  })

  it('preserves an earlier block comment when a trailing block comment holds a notation', async () => {
    const lines = getHastLines(await codeToHast('/* keep */ foo /* [!code --] */', {
      lang: 'txt',
      theme: 'github-dark',
      transformers: [
        transformerNotationDiff(),
      ],
    }))

    expect(lines[0].classes).toEqual(['line', 'diff', 'remove'])
    expect(lines[0].text).toBe('/* keep */ foo')
  })

  it('matches notations case-insensitively', async () => {
    const lines = getHastLines(await codeToHast('foo // [!CODE ++]\nbar [!CoDe --]', {
      lang: 'txt',
      theme: 'github-dark',
      transformers: [
        transformerNotationDiff(),
      ],
    }))

    expect(lines[0].classes).toEqual(['line', 'diff', 'add'])
    expect(lines[0].text).toBe('foo')
    expect(lines[1].classes).toEqual(['line', 'diff', 'remove'])
    expect(lines[1].text).toBe('bar')
  })

  it('removes standalone notation lines (prefixed, bare, indented, block) and applies them to the next line', async () => {
    for (const prefix of [
      '// [!code ++]',
      '  [!code ++]',
      '  /* [!code ++] */',
      '  <!-- [!code ++] -->',
    ]) {
      const lines = getHastLines(await codeToHast(`${prefix}\nbar`, {
        lang: 'txt',
        theme: 'github-dark',
        transformers: [
          transformerNotationDiff(),
        ],
      }))

      expect(lines, prefix).toHaveLength(1)
      expect(lines[0].classes, prefix).toEqual(['line', 'diff', 'add'])
      expect(lines[0].text, prefix).toBe('bar')
    }
  })

  it('preserves leading indentation and text when a standalone or trailing notation is unmatched', async () => {
    const lines = getHastLines(await codeToHast('  [!code highlight]\n  // [!code highlight]\nfoo // [!code highlight]\nfoo [!code --] [!code highlight]', {
      lang: 'txt',
      theme: 'github-dark',
      transformers: [
        transformerNotationDiff(),
      ],
    }))

    expect(lines).toHaveLength(4)
    expect(lines[0].classes).toEqual(['line'])
    expect(lines[0].text).toBe('  [!code highlight]')
    expect(lines[1].classes).toEqual(['line'])
    expect(lines[1].text).toBe('  // [!code highlight]')
    expect(lines[2].classes).toEqual(['line'])
    expect(lines[2].text).toBe('foo // [!code highlight]')
    expect(lines[3].classes).toEqual(['line', 'diff', 'remove'])
    expect(lines[3].text).toBe('foo [!code highlight]')
  })

  it('supports multiple notations on the same line', async () => {
    const lines = getHastLines(await codeToHast('foo // [!code ++] [!code focus]\nbar [!code --] [!code highlight]', {
      lang: 'txt',
      theme: 'github-dark',
      transformers: [
        transformerNotationDiff(),
        transformerNotationFocus(),
        transformerNotationHighlight(),
      ],
    }))

    expect(lines).toHaveLength(2)
    expect(lines[0].classes).toEqual(['line', 'diff', 'add', 'focused'])
    expect(lines[0].text).toBe('foo')
    expect(lines[1].classes).toEqual([
      'line',
      'diff',
      'remove',
      'highlighted',
    ])
    expect(lines[1].text).toBe('bar')
  })

  it('supports highlight, focus, error-level, map, word-highlight, and fold transformers', async () => {
    const highlight = getHastLines(await codeToHast('foo [!code highlight:2]\nbar\nbaz', {
      lang: 'txt',
      theme: 'github-dark',
      transformers: [
        transformerNotationHighlight(),
      ],
    }))
    expect(highlight.map(l => l.classes)).toEqual([
      ['line', 'highlighted'],
      ['line', 'highlighted'],
      ['line'],
    ])
    expect(highlight[0].text).toBe('foo')

    const focus = getHastLines(await codeToHast('foo [!code focus]', {
      lang: 'txt',
      theme: 'github-dark',
      transformers: [
        transformerNotationFocus(),
      ],
    }))
    expect(focus[0].classes).toEqual(['line', 'focused'])
    expect(focus[0].text).toBe('foo')

    const error = getHastLines(await codeToHast('foo [!code error]', {
      lang: 'txt',
      theme: 'github-dark',
      transformers: [
        transformerNotationErrorLevel(),
      ],
    }))
    expect(error[0].classes).toEqual(['line', 'highlighted', 'error'])
    expect(error[0].text).toBe('foo')

    const mapped = getHastLines(await codeToHast('foo [!code custom]', {
      lang: 'txt',
      theme: 'github-dark',
      transformers: [
        transformerNotationMap({
          classMap: { custom: 'my-line' },
        }),
      ],
    }))
    expect(mapped[0].classes).toEqual(['line', 'my-line'])
    expect(mapped[0].text).toBe('foo')

    const wordHtml = await codeToHtml('hello world [!code word:world]', {
      lang: 'txt',
      theme: 'github-dark',
      transformers: [
        transformerNotationWordHighlight(),
      ],
    })
    expect(wordHtml).toContain('<span class="highlighted-word">world</span>')
    expect(wordHtml).not.toContain('[!code')

    const folded = getHastLines(await codeToHast('a\nb [!code fold:start]\nc\nd [!code fold:end]', {
      lang: 'txt',
      theme: 'github-dark',
      transformers: [
        transformerNotationFold(),
      ],
    }))
    expect(folded).toHaveLength(2)
    expect(folded[0].text).toBe('a')
    expect(folded[1].classes).toContain('fold')
    expect(folded[1].text).toBe('b\nc\nd')

    const standaloneFold = getHastLines(await codeToHast('a\n[!code fold:start]\nb\n[!code fold:end]\nc', {
      lang: 'txt',
      theme: 'github-dark',
      transformers: [
        transformerNotationFold(),
      ],
    }))
    expect(standaloneFold).toHaveLength(3)
    expect(standaloneFold[1].classes).toContain('fold')
    expect(standaloneFold[1].text).toBe('b')
  })

  it('works with `mergeWhitespaces: "never"`, `removeEmptyLines: false`, and `matchAlgorithm: "v1"`', async () => {
    const splitWs = getHastLines(await codeToHast('  foo // [!code --]', {
      lang: 'txt',
      theme: 'github-dark',
      mergeWhitespaces: 'never',
      transformers: [
        transformerNotationDiff(),
      ],
    }))
    expect(splitWs[0].classes).toEqual(['line', 'diff', 'remove'])
    expect(splitWs[0].text).toBe('  foo')

    const keptEmpty = getHastLines(await codeToHast('foo\n[!code ++]\nbar', {
      lang: 'txt',
      theme: 'github-dark',
      transformers: [
        transformerNotationDiff({ removeEmptyLines: false }),
      ],
    }))
    expect(keptEmpty).toHaveLength(3)
    expect(keptEmpty[1]).toEqual({
      classes: ['line', 'diff', 'add'],
      text: '',
      childCount: 0,
    })

    const plainV1 = getHastLines(await codeToHast('foo\n// [!code ++]\nbar', {
      lang: 'txt',
      theme: 'github-dark',
      transformers: [
        transformerNotationDiff({ matchAlgorithm: 'v1' }),
      ],
    }))
    const jsV1 = getHastLines(await codeToHast('foo\n// [!code ++]\nbar', {
      lang: 'js',
      theme: 'github-dark',
      transformers: [
        transformerNotationDiff({ matchAlgorithm: 'v1' }),
      ],
    }))
    expect(plainV1).toEqual(jsV1)
  })

  it('leaves mid-line notations, non-notation comments, and prose inside block comments untouched', async () => {
    const code = [
      'Use [!code --] to mark removed lines',
      'Use // [!code --] to mark removed lines',
      'foo /* use [!code --] */',
      'foo -->',
      '<!-- a --> foo -->',
      '   ',
      'foo // not a notation',
      'https://example.com/path',
    ].join('\n')
    const lines = getHastLines(await codeToHast(code, {
      lang: 'txt',
      theme: 'github-dark',
      transformers: [
        transformerNotationDiff(),
      ],
    }))

    expect(lines.map(l => l.classes)).toEqual(Array.from({ length: 8 }, () => ['line']))
    expect(lines.map(l => l.text)).toEqual(code.split('\n'))
  })

  it('skips empty and non-text plain lines in parseComments', () => {
    const lines: Element[] = [
      {
        type: 'element',
        tagName: 'span',
        properties: { class: 'line' },
        children: [],
      },
      {
        type: 'element',
        tagName: 'span',
        properties: { class: 'line' },
        children: [
          {
            type: 'element',
            tagName: 'span',
            properties: {},
            children: [
              { type: 'text', value: 'foo' },
              { type: 'text', value: ' // [!code --]' },
            ],
          },
        ],
      },
    ]

    expect(parseComments(lines, false, 'v3', { plain: true })).toEqual([])
  })

  it('highlights a line that contains a mid-line literal notation followed by a trailing notation', async () => {
    const lines = getHastLines(await codeToHast('Use [!code ++] to mark added lines // [!code highlight]', {
      lang: 'txt',
      theme: 'github-dark',
      transformers: [
        transformerNotationDiff(),
        transformerNotationHighlight(),
      ],
    }))

    expect(lines[0].classes).toEqual(['line', 'highlighted'])
    expect(lines[0].text).toBe('Use [!code ++] to mark added lines')
  })

  it('does not treat comment characters attached to words or URLs as prefixes', async () => {
    const lines = getHastLines(await codeToHast('C# [!code ++]\nfoo-- [!code --]\nhttps://[!code ++]', {
      lang: 'txt',
      theme: 'github-dark',
      transformers: [
        transformerNotationDiff(),
      ],
    }))

    expect(lines[0]).toMatchObject({
      classes: ['line', 'diff', 'add'],
      text: 'C#',
    })
    expect(lines[1]).toMatchObject({
      classes: ['line', 'diff', 'remove'],
      text: 'foo--',
    })
    expect(lines[2]).toMatchObject({
      classes: ['line', 'diff', 'add'],
      text: 'https://',
    })
  })

  it('respects escaped notations with `transformerRemoveNotationEscape`', async () => {
    const html = await codeToHtml('foo // [\\!code --]\nbar [\\!code ++]', {
      lang: 'txt',
      theme: 'github-dark',
      transformers: [
        transformerNotationDiff(),
        transformerRemoveNotationEscape(),
      ],
    })

    expect(html).not.toContain('diff')
    expect(html).toContain('foo // [!code --]')
    expect(html).toContain('bar [!code ++]')
  })

  it('does not alter tokenized languages', async () => {
    const htmlLines = getHastLines(await codeToHast('<div>[!code ++]</div>', {
      lang: 'html',
      theme: 'github-dark',
      transformers: [
        transformerNotationDiff(),
      ],
    }))
    expect(htmlLines[0].classes).toEqual(['line'])
    expect(htmlLines[0].text).toBe('<div>[!code ++]</div>')

    const jsLines = getHastLines(await codeToHast('const a = 1 // [!code --]\nconst b = 2', {
      lang: 'js',
      theme: 'github-dark',
      transformers: [
        transformerNotationDiff(),
      ],
    }))
    expect(jsLines[0].classes).toEqual(['line', 'diff', 'remove'])
    expect(jsLines[0].text).toBe('const a = 1')
    expect(jsLines[1].classes).toEqual(['line'])
  })
})
