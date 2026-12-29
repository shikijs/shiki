import type { Element, ElementContent, Root } from 'hast'
import { codeToHast, codeToHtml, createHighlighter } from 'shiki'
import { describe, expect, it } from 'vitest'
import {
  createCommentNotationTransformer,
  transformerNotationDiff,
  transformerNotationErrorLevel,
  transformerNotationFocus,
  transformerNotationHighlight,
  transformerNotationMap,
  transformerNotationWordHighlight,
  transformerRemoveLineBreak,
} from '../src'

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

describe.each(['tsx', 'jsx'] as const)('notation in %s', (lang) => {
  describe.each(['github-dark', 'github-light', 'vitesse-dark'] as const)('%s', (theme) => {
    const options = {
      lang,
      theme,
      transformers: [
        transformerNotationHighlight(),
      ],
    }

    it.each([
      '<div /> {/* [!code highlight] */}',
      '<div />{/* [!code highlight] */}',
      '{/* [!code highlight] */}\n    <div />',
    ])('removes the notation and highlights only the tag for %s', async (target) => {
      const code = `const Test = () => (
  <div>
    ${target}
  </div>
)`
      const lines = getHastLines(await codeToHast(code, options))
      expect(lines.map(line => line.text.trim())).toEqual([
        'const Test = () => (',
        '<div>',
        '<div />',
        '</div>',
        ')',
      ])
      expect(lines.filter(line => line.classes.includes('highlighted'))).toEqual([lines[2]])
    })

    it('preserves ordinary JSX comments and JavaScript braces', async () => {
      const code = `const Test = () => (
  <div>
    <div /> {/* keep me */}
  </div>
)
function f() {/* [!code highlight] */}
const fn = () => {/* [!code highlight] */}
const count = 1 /* [!code highlight] */
const obj = { count: 1 /* [!code highlight] */ }`
      const lines = getHastLines(await codeToHast(code, options))
      expect(lines[2].text.trim()).toBe('<div /> {/* keep me */}')
      expect(lines[5].text).toBe('function f() {}')
      expect(lines[6].text).toBe('const fn = () => {}')
      expect(lines[7].text).toBe('const count = 1')
      expect(lines[8].text).toBe('const obj = { count: 1 }')
    })
  })
})

it('removes JSX braces after word highlighting splits the tag token', async () => {
  const lines = getHastLines(await codeToHast('<div>\n  <div /> {/* [!code word:<div />] */}\n</div>', {
    lang: 'tsx',
    theme: 'github-dark',
    transformers: [
      transformerNotationWordHighlight(),
    ],
  }))
  expect(lines[1].text.trim()).toBe('<div />')
})

it('keeps parenthesized JSX text before a notation', async () => {
  const lines = getHastLines(await codeToHast('<div>\n  Items ({count}) {/* [!code highlight] */}\n</div>', {
    lang: 'jsx',
    theme: 'vitesse-dark',
    transformers: [
      transformerNotationHighlight(),
    ],
  }))
  expect(lines[1].text.trim()).toBe('Items ({count})')
  expect(lines[1].classes).toContain('highlighted')
})

it('distinguishes JSX fragments from TypeScript generics', async () => {
  const code = `class Box
  <T> {/* [!code highlight] */}
const Test = () => (
  <> {/* [!code highlight] */}
  </>
)`
  const lines = getHastLines(await codeToHast(code, {
    lang: 'tsx',
    theme: 'github-dark',
    transformers: [
      transformerNotationHighlight(),
    ],
  }))
  expect(lines[1].text.trim()).toBe('<T> {}')
  expect(lines[3].text.trim()).toBe('<>')
  expect(lines[3].classes).toContain('highlighted')
})

describe('notation removeEmptyLines option', () => {
  it('preserves empty annotated line in transformerNotationHighlight when removeEmptyLines is false', async () => {
    const code = `hello.world() // [!code highlight]\n// [!code highlight]`

    const html = await codeToHtml(code, {
      lang: 'js',
      theme: 'github-dark',
      transformers: [
        transformerNotationHighlight({ removeEmptyLines: false }),
      ],
    })
    const hast = await codeToHast(code, {
      lang: 'js',
      theme: 'github-dark',
      transformers: [
        transformerNotationHighlight({ removeEmptyLines: false }),
      ],
    })

    const lines = getHastLines(hast)
    expect(lines).toHaveLength(2)
    expect(lines[0].classes).toEqual(['line', 'highlighted'])
    expect(lines[0].text.trim()).toBe('hello.world()')
    expect(lines[1]).toEqual({
      classes: ['line', 'highlighted'],
      text: '',
      childCount: 0,
    })
    expect(html).toContain('<span class="line highlighted"></span>')
    expect(html).not.toContain('[!code')
  })

  it('keeps default behavior of removing empty annotated lines when removeEmptyLines is omitted', async () => {
    const code = `hello.world() // [!code highlight]\n// [!code highlight]`

    const hast = await codeToHast(code, {
      lang: 'js',
      theme: 'github-dark',
      transformers: [
        transformerNotationHighlight(),
      ],
    })

    const lines = getHastLines(hast)
    expect(lines).toHaveLength(1)
    expect(lines[0].classes).toEqual(['line', 'highlighted'])
    expect(lines[0].text.trim()).toBe('hello.world()')
  })

  it('preserves empty diff lines without shifting class to the next line', async () => {
    const code = `const a = 1 // [!code ++]\n// [!code ++]\nconst b = 2`

    const hast = await codeToHast(code, {
      lang: 'js',
      theme: 'github-dark',
      transformers: [
        transformerNotationDiff({ removeEmptyLines: false }),
        transformerRemoveLineBreak(),
      ],
    })

    const lines = getHastLines(hast)
    expect(lines).toHaveLength(3)
    expect(lines[0].classes).toEqual(['line', 'diff', 'add'])
    expect(lines[1]).toEqual({
      classes: ['line', 'diff', 'add'],
      text: '',
      childCount: 0,
    })
    expect(lines[2].classes).toEqual(['line'])
    expect(lines[2].text).toBe('const b = 2')
  })

  it('counts the kept empty line in multi-line ranges when removeEmptyLines is false', async () => {
    const code = `// [!code highlight:2]\nconst a = 1\nconst b = 2`

    const hast = await codeToHast(code, {
      lang: 'js',
      theme: 'github-dark',
      transformers: [
        transformerNotationHighlight({ removeEmptyLines: false }),
      ],
    })

    const lines = getHastLines(hast)
    expect(lines).toHaveLength(3)
    expect(lines[0]).toEqual({
      classes: ['line', 'highlighted'],
      text: '',
      childCount: 0,
    })
    expect(lines[1].classes).toEqual(['line', 'highlighted'])
    expect(lines[1].text).toBe('const a = 1')
    expect(lines[2].classes).toEqual(['line'])
  })

  it('works with matchAlgorithm v1 when removeEmptyLines is false', async () => {
    const code = `// [!code highlight]\nconst a = 1`

    const hast = await codeToHast(code, {
      lang: 'js',
      theme: 'github-dark',
      transformers: [
        transformerNotationHighlight({ matchAlgorithm: 'v1', removeEmptyLines: false }),
      ],
    })

    const lines = getHastLines(hast)
    expect(lines).toHaveLength(2)
    expect(lines[0]).toEqual({
      classes: ['line', 'highlighted'],
      text: '',
      childCount: 0,
    })
    expect(lines[1].classes).toEqual(['line'])
  })

  it('supports removeEmptyLines: false across focus, error-level, map, and word-highlight transformers', async () => {
    const focusLines = getHastLines(await codeToHast(`// [!code focus]\nconst a = 1`, {
      lang: 'js',
      theme: 'github-dark',
      transformers: [
        transformerNotationFocus({ removeEmptyLines: false }),
      ],
    }))
    expect(focusLines).toHaveLength(2)
    expect(focusLines[0]).toEqual({
      classes: ['line', 'focused'],
      text: '',
      childCount: 0,
    })
    expect(focusLines[1].classes).toEqual(['line'])

    const errorLines = getHastLines(await codeToHast(`// [!code error]\nconst a = 1`, {
      lang: 'js',
      theme: 'github-dark',
      transformers: [
        transformerNotationErrorLevel({ removeEmptyLines: false }),
      ],
    }))
    expect(errorLines).toHaveLength(2)
    expect(errorLines[0]).toEqual({
      classes: ['line', 'highlighted', 'error'],
      text: '',
      childCount: 0,
    })
    expect(errorLines[1].classes).toEqual(['line'])

    const mapLines = getHastLines(await codeToHast(`// [!code custom]\nconst a = 1`, {
      lang: 'js',
      theme: 'github-dark',
      transformers: [
        transformerNotationMap({
          classMap: { custom: 'my-line' },
          removeEmptyLines: false,
        }),
      ],
    }))
    expect(mapLines).toHaveLength(2)
    expect(mapLines[0]).toEqual({
      classes: ['line', 'my-line'],
      text: '',
      childCount: 0,
    })
    expect(mapLines[1].classes).toEqual(['line'])

    const wordHtml = await codeToHtml(`// [!code word:hello]\nconst hello = 1`, {
      lang: 'js',
      theme: 'github-dark',
      transformers: [
        transformerNotationWordHighlight({ removeEmptyLines: false }),
      ],
    })
    const wordLines = getHastLines(await codeToHast(`// [!code word:hello]\nconst hello = 1`, {
      lang: 'js',
      theme: 'github-dark',
      transformers: [
        transformerNotationWordHighlight({ removeEmptyLines: false }),
      ],
    }))
    expect(wordLines).toHaveLength(2)
    expect(wordLines[0]).toEqual({
      classes: ['line'],
      text: '',
      childCount: 0,
    })
    expect(wordHtml).toContain('highlighted-word')
  })

  it('supports stacked notation transformers on a single empty line', async () => {
    const code = `// [!code ++] [!code focus]\nconst a = 1`

    const hast = await codeToHast(code, {
      lang: 'js',
      theme: 'github-dark',
      transformers: [
        transformerNotationDiff({ removeEmptyLines: false }),
        transformerNotationFocus({ removeEmptyLines: false }),
      ],
    })

    const lines = getHastLines(hast)
    expect(lines).toHaveLength(2)
    expect(lines[0]).toEqual({
      classes: ['line', 'diff', 'add', 'focused'],
      text: '',
      childCount: 0,
    })
    expect(lines[1].classes).toEqual(['line'])
  })

  it('composes mixed removeEmptyLines settings predictably regardless of transformer order', async () => {
    const code = `// [!code ++] [!code focus]\nconst a = 1`

    const falseFirst = getHastLines(await codeToHast(code, {
      lang: 'js',
      theme: 'github-dark',
      transformers: [
        transformerNotationDiff({ removeEmptyLines: false }),
        transformerNotationFocus(),
      ],
    }))
    const trueFirst = getHastLines(await codeToHast(code, {
      lang: 'js',
      theme: 'github-dark',
      transformers: [
        transformerNotationFocus(),
        transformerNotationDiff({ removeEmptyLines: false }),
      ],
    }))

    expect(falseFirst).toEqual(trueFirst)
    expect(falseFirst).toHaveLength(2)
    expect(falseFirst[0]).toEqual({
      classes: ['line', 'diff', 'add'],
      text: '',
      childCount: 0,
    })
    expect(falseFirst[1].classes).toEqual(['line', 'focused'])
    expect(falseFirst[1].text).toBe('const a = 1')

    const v1FalseFirst = getHastLines(await codeToHast(code, {
      lang: 'js',
      theme: 'github-dark',
      transformers: [
        transformerNotationDiff({ matchAlgorithm: 'v1', removeEmptyLines: false }),
        transformerNotationFocus({ matchAlgorithm: 'v1' }),
      ],
    }))
    const v1TrueFirst = getHastLines(await codeToHast(code, {
      lang: 'js',
      theme: 'github-dark',
      transformers: [
        transformerNotationFocus({ matchAlgorithm: 'v1' }),
        transformerNotationDiff({ matchAlgorithm: 'v1', removeEmptyLines: false }),
      ],
    }))

    expect(v1FalseFirst).toHaveLength(2)
    expect(v1TrueFirst).toHaveLength(2)
    expect(v1FalseFirst[0].text).toBe('')
    expect(v1FalseFirst[0].childCount).toBe(0)
    expect([...v1FalseFirst[0].classes].sort()).toEqual(['add', 'diff', 'focused', 'line'])
    expect([...v1TrueFirst[0].classes].sort()).toEqual(['add', 'diff', 'focused', 'line'])
    expect(v1FalseFirst[1].classes).toEqual(['line'])
    expect(v1TrueFirst[1].classes).toEqual(['line'])
  })

  it('cleans indented standalone and inline JSX comments properly when removeEmptyLines is false', async () => {
    const indentedJs = getHastLines(await codeToHast(`  // [!code highlight]\n  const a = 1`, {
      lang: 'js',
      theme: 'github-dark',
      transformers: [
        transformerNotationHighlight({ removeEmptyLines: false }),
      ],
    }))
    expect(indentedJs).toHaveLength(2)
    expect(indentedJs[0]).toEqual({
      classes: ['line', 'highlighted'],
      text: '',
      childCount: 0,
    })
    expect(indentedJs[1].classes).toEqual(['line'])
    expect(indentedJs[1].text).toBe('  const a = 1')

    const standaloneJsx = getHastLines(await codeToHast(`<div>\n  {/* [!code highlight] */}\n  <span>hi</span>\n</div>`, {
      lang: 'jsx',
      theme: 'github-dark',
      transformers: [
        transformerNotationHighlight({ removeEmptyLines: false }),
      ],
    }))
    expect(standaloneJsx).toHaveLength(4)
    expect(standaloneJsx[1]).toEqual({
      classes: ['line', 'highlighted'],
      text: '',
      childCount: 0,
    })
    expect(standaloneJsx[2].classes).toEqual(['line'])
    expect(standaloneJsx[2].text).toBe('  <span>hi</span>')

    const inlineJsx = getHastLines(await codeToHast(`<div>\n  hello {/* [!code highlight] */}\n</div>`, {
      lang: 'jsx',
      theme: 'vitesse-dark',
      transformers: [
        transformerNotationHighlight({ removeEmptyLines: false }),
      ],
    }))
    expect(inlineJsx).toHaveLength(3)
    expect(inlineJsx[1].classes).toEqual(['line', 'highlighted'])
    expect(inlineJsx[1].text.trim()).toBe('hello')
  })

  it('preserves multi-token comment-only lines (rose-pine) when removeEmptyLines is false', async () => {
    using highlighter = await createHighlighter({
      themes: ['rose-pine'],
      langs: ['yaml'],
    })

    const hast = highlighter.codeToHast(`# [!code highlight]\nfoo: 1`, {
      lang: 'yaml',
      theme: 'rose-pine',
      transformers: [
        transformerNotationHighlight({ removeEmptyLines: false }),
      ],
    })

    const lines = getHastLines(hast)
    expect(lines).toHaveLength(2)
    expect(lines[0]).toEqual({
      classes: ['line', 'highlighted'],
      text: '',
      childCount: 0,
    })
    expect(lines[1].classes).toEqual(['line'])
    expect(lines[1].text).toBe('foo: 1')
  })

  it('supports removeEmptyLines parameter on createCommentNotationTransformer', async () => {
    const customTransformer = createCommentNotationTransformer(
      'custom-highlight',
      /\s*@hl/,
      function (_match, _line, _comment, lines, index) {
        this.addClassToHast(lines[index], 'highlighted')
        return true
      },
      'v3',
      false,
    )

    const hast = await codeToHast(`# @hl\nbar`, {
      lang: 'yaml',
      theme: 'github-dark',
      transformers: [customTransformer],
    })

    const lines = getHastLines(hast)
    expect(lines).toHaveLength(2)
    expect(lines[0]).toEqual({
      classes: ['line', 'highlighted'],
      text: '',
      childCount: 0,
    })
    expect(lines[1].classes).toEqual(['line'])
  })
})
