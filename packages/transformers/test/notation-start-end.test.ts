import type { Element, ElementContent, Root } from 'hast'
import { codeToHast, codeToHtml, createHighlighter } from 'shiki'
import { describe, expect, it } from 'vitest'
import {
  transformerNotationDiff,
  transformerNotationErrorLevel,
  transformerNotationFocus,
  transformerNotationHighlight,
  transformerNotationMap,
  transformerRemoveNotationEscape,
} from '../src'

function extractText(node: ElementContent): string {
  if (node.type === 'text')
    return node.value
  if (node.type === 'element')
    return node.children.map(extractText).join('')
  return ''
}

function getClasses(node: Element): string[] {
  const className = node.properties?.class
  return Array.isArray(className)
    ? className.map(String)
    : typeof className === 'string'
      ? className.split(/\s+/).filter(Boolean)
      : []
}

function getHastInfo(root: Root): {
  preClasses: string[]
  codeClasses: string[]
  lines: { classes: string[], text: string }[]
} {
  const pre = root.children[0] as Element
  const code = pre.children[0] as Element
  const lines = code.children
    .filter((child): child is Element => child.type === 'element')
    .map(line => ({
      classes: getClasses(line),
      text: line.children.map(extractText).join(''),
    }))
  return {
    preClasses: getClasses(pre),
    codeClasses: getClasses(code),
    lines,
  }
}

describe('notation :start and :end range blocks', () => {
  it('supports standalone :start and :end comments in v3', async () => {
    const code = [
      'const a = 1',
      '// [!code highlight:start]',
      'const b = 2',
      'const c = 3',
      '// [!code highlight:end]',
      'const d = 4',
    ].join('\n')

    const info = getHastInfo(await codeToHast(code, {
      lang: 'js',
      theme: 'github-dark',
      transformers: [
        transformerNotationHighlight(),
      ],
    }))

    expect(info.preClasses).toContain('has-highlighted')
    expect(info.lines).toEqual([
      {
        classes: ['line'],
        text: 'const a = 1',
      },
      {
        classes: ['line', 'highlighted'],
        text: 'const b = 2',
      },
      {
        classes: ['line', 'highlighted'],
        text: 'const c = 3',
      },
      {
        classes: ['line'],
        text: 'const d = 4',
      },
    ])
  })

  it('supports inline trailing :start and :end comments (inclusive)', async () => {
    const code = [
      'const a = 1',
      'const b = 2 // [!code highlight:start]',
      'const c = 3',
      'const d = 4 // [!code highlight:end]',
      'const e = 5',
    ].join('\n')

    const info = getHastInfo(await codeToHast(code, {
      lang: 'js',
      theme: 'github-dark',
      transformers: [
        transformerNotationHighlight(),
      ],
    }))

    expect(info.preClasses).toContain('has-highlighted')
    expect(info.lines.map(l => ({
      classes: l.classes,
      text: l.text.trim(),
    }))).toEqual([
      {
        classes: ['line'],
        text: 'const a = 1',
      },
      {
        classes: ['line', 'highlighted'],
        text: 'const b = 2',
      },
      {
        classes: ['line', 'highlighted'],
        text: 'const c = 3',
      },
      {
        classes: ['line', 'highlighted'],
        text: 'const d = 4',
      },
      {
        classes: ['line'],
        text: 'const e = 5',
      },
    ])
  })

  it('supports mixed standalone and inline :start / :end comments', async () => {
    const standaloneToInline = getHastInfo(await codeToHast([
      '// [!code highlight:start]',
      'const a = 1',
      'const b = 2 // [!code highlight:end]',
      'const c = 3',
    ].join('\n'), {
      lang: 'js',
      theme: 'github-dark',
      transformers: [
        transformerNotationHighlight(),
      ],
    }))

    expect(standaloneToInline.lines.map(l => ({
      classes: l.classes,
      text: l.text.trim(),
    }))).toEqual([
      {
        classes: ['line', 'highlighted'],
        text: 'const a = 1',
      },
      {
        classes: ['line', 'highlighted'],
        text: 'const b = 2',
      },
      {
        classes: ['line'],
        text: 'const c = 3',
      },
    ])

    const inlineToStandalone = getHastInfo(await codeToHast([
      'const a = 1 // [!code highlight:start]',
      'const b = 2',
      '// [!code highlight:end]',
      'const c = 3',
    ].join('\n'), {
      lang: 'js',
      theme: 'github-dark',
      transformers: [
        transformerNotationHighlight(),
      ],
    }))

    expect(inlineToStandalone.lines.map(l => ({
      classes: l.classes,
      text: l.text.trim(),
    }))).toEqual([
      {
        classes: ['line', 'highlighted'],
        text: 'const a = 1',
      },
      {
        classes: ['line', 'highlighted'],
        text: 'const b = 2',
      },
      {
        classes: ['line'],
        text: 'const c = 3',
      },
    ])

    const sameLine = getHastInfo(await codeToHast(
      'const a = 1 // [!code highlight:start] [!code highlight:end]\nconst b = 2',
      {
        lang: 'js',
        theme: 'github-dark',
        transformers: [
          transformerNotationHighlight(),
        ],
      },
    ))

    expect(sameLine.lines.map(l => ({
      classes: l.classes,
      text: l.text.trim(),
    }))).toEqual([
      {
        classes: ['line', 'highlighted'],
        text: 'const a = 1',
      },
      {
        classes: ['line'],
        text: 'const b = 2',
      },
    ])
  })

  it('works across diff, highlight (including hl), focus, error-level, and custom notation map', async () => {
    const diff = getHastInfo(await codeToHast([
      '// [!code --:start]',
      'const old1 = 1',
      'const old2 = 2',
      '// [!code --:end]',
      '// [!code ++:start]',
      'const new1 = 1',
      '',
      'const new2 = 2',
      '// [!code ++:end]',
    ].join('\n'), {
      lang: 'js',
      theme: 'github-dark',
      transformers: [
        transformerNotationDiff({ classActiveCode: 'has-diff-code' }),
      ],
    }))

    expect(diff.preClasses).toContain('has-diff')
    expect(diff.codeClasses).toContain('has-diff-code')
    expect(diff.lines).toEqual([
      {
        classes: ['line', 'diff', 'remove'],
        text: 'const old1 = 1',
      },
      {
        classes: ['line', 'diff', 'remove'],
        text: 'const old2 = 2',
      },
      {
        classes: ['line', 'diff', 'add'],
        text: 'const new1 = 1',
      },
      {
        classes: ['line', 'diff', 'add'],
        text: '',
      },
      {
        classes: ['line', 'diff', 'add'],
        text: 'const new2 = 2',
      },
    ])

    const hl = getHastInfo(await codeToHast([
      '// [!code hl:start]',
      'const a = 1',
      '// [!code hl:end]',
    ].join('\n'), {
      lang: 'js',
      theme: 'github-dark',
      transformers: [
        transformerNotationHighlight(),
      ],
    }))
    expect(hl.lines).toEqual([
      {
        classes: ['line', 'highlighted'],
        text: 'const a = 1',
      },
    ])

    const focus = getHastInfo(await codeToHast([
      'const a = 1',
      '// [!code focus:start]',
      'const b = 2',
      'const c = 3',
      '// [!code focus:end]',
    ].join('\n'), {
      lang: 'js',
      theme: 'github-dark',
      transformers: [
        transformerNotationFocus({ classActiveCode: 'has-focus-code' }),
      ],
    }))
    expect(focus.preClasses).toContain('has-focused')
    expect(focus.codeClasses).toContain('has-focus-code')
    expect(focus.lines).toEqual([
      {
        classes: ['line'],
        text: 'const a = 1',
      },
      {
        classes: ['line', 'focused'],
        text: 'const b = 2',
      },
      {
        classes: ['line', 'focused'],
        text: 'const c = 3',
      },
    ])

    const errorLevel = getHastInfo(await codeToHast([
      '// [!code error:start]',
      'bad1()',
      '// [!code error:end]',
      '// [!code warning:start]',
      'warn1()',
      '// [!code warning:end]',
      '// [!code info:start]',
      'info1()',
      '// [!code info:end]',
    ].join('\n'), {
      lang: 'js',
      theme: 'github-dark',
      transformers: [
        transformerNotationErrorLevel(),
      ],
    }))
    expect(errorLevel.preClasses).toContain('has-highlighted')
    expect(errorLevel.lines).toEqual([
      {
        classes: ['line', 'highlighted', 'error'],
        text: 'bad1()',
      },
      {
        classes: ['line', 'highlighted', 'warning'],
        text: 'warn1()',
      },
      {
        classes: ['line', 'highlighted', 'info'],
        text: 'info1()',
      },
    ])

    const customMap = getHastInfo(await codeToHast([
      '// [!code custom:start]',
      'const x = 1',
      'const y = 2',
      '// [!code custom:end]',
      'const z = 3',
    ].join('\n'), {
      lang: 'js',
      theme: 'github-dark',
      transformers: [
        transformerNotationMap({
          classMap: {
            custom: ['my-block', 'active'],
          },
          classActivePre: 'has-custom-pre',
          classActiveCode: 'has-custom-code',
        }),
      ],
    }))
    expect(customMap.preClasses).toContain('has-custom-pre')
    expect(customMap.codeClasses).toContain('has-custom-code')
    expect(customMap.lines).toEqual([
      {
        classes: ['line', 'my-block', 'active'],
        text: 'const x = 1',
      },
      {
        classes: ['line', 'my-block', 'active'],
        text: 'const y = 2',
      },
      {
        classes: ['line'],
        text: 'const z = 3',
      },
    ])
  })

  it('supports nested and interleaved blocks across different transformers regardless of order', async () => {
    const code = [
      '// [!code highlight:start]',
      'const a = 1',
      '// [!code ++:start]',
      'const b = 2',
      '// [!code ++:end]',
      'const c = 3',
      '// [!code highlight:end]',
      'const d = 4',
    ].join('\n')

    const hlFirst = getHastInfo(await codeToHast(code, {
      lang: 'js',
      theme: 'github-dark',
      transformers: [
        transformerNotationHighlight(),
        transformerNotationDiff(),
      ],
    }))

    const diffFirst = getHastInfo(await codeToHast(code, {
      lang: 'js',
      theme: 'github-dark',
      transformers: [
        transformerNotationDiff(),
        transformerNotationHighlight(),
      ],
    }))

    for (const info of [hlFirst, diffFirst]) {
      expect(info.lines.map(l => ({
        classes: [...l.classes].sort(),
        text: l.text,
      }))).toEqual([
        {
          classes: ['highlighted', 'line'],
          text: 'const a = 1',
        },
        {
          classes: ['add', 'diff', 'highlighted', 'line'],
          text: 'const b = 2',
        },
        {
          classes: ['highlighted', 'line'],
          text: 'const c = 3',
        },
        {
          classes: ['line'],
          text: 'const d = 4',
        },
      ])
    }
  })

  it('supports interleaved tags, same-line end+start transitions, nested same-tag blocks, and sequential blocks', async () => {
    const interleaved = getHastInfo(await codeToHast([
      '// [!code ++:start]',
      'const a = 1',
      '// [!code --:start]',
      'const b = 2',
      '// [!code ++:end]',
      'const c = 3',
      '// [!code --:end]',
    ].join('\n'), {
      lang: 'js',
      theme: 'github-dark',
      transformers: [
        transformerNotationDiff(),
      ],
    }))

    expect(interleaved.lines).toEqual([
      {
        classes: ['line', 'diff', 'add'],
        text: 'const a = 1',
      },
      {
        classes: ['line', 'diff', 'add', 'remove'],
        text: 'const b = 2',
      },
      {
        classes: ['line', 'diff', 'remove'],
        text: 'const c = 3',
      },
    ])

    const transition = getHastInfo(await codeToHast([
      '// [!code --:start]',
      'const oldVal = 1',
      '// [!code --:end] [!code ++:start]',
      'const newVal = 2',
      '// [!code ++:end]',
    ].join('\n'), {
      lang: 'js',
      theme: 'github-dark',
      transformers: [
        transformerNotationDiff(),
      ],
    }))

    expect(transition.lines).toEqual([
      {
        classes: ['line', 'diff', 'remove'],
        text: 'const oldVal = 1',
      },
      {
        classes: ['line', 'diff', 'add'],
        text: 'const newVal = 2',
      },
    ])

    const nestedSameTag = getHastInfo(await codeToHast([
      '// [!code highlight:start]',
      'const a = 1',
      '// [!code highlight:start]',
      'const b = 2',
      '// [!code highlight:end]',
      'const c = 3',
      '// [!code highlight:end]',
      'const d = 4',
    ].join('\n'), {
      lang: 'js',
      theme: 'github-dark',
      transformers: [
        transformerNotationHighlight(),
      ],
    }))

    expect(nestedSameTag.lines).toEqual([
      {
        classes: ['line', 'highlighted'],
        text: 'const a = 1',
      },
      {
        classes: ['line', 'highlighted'],
        text: 'const b = 2',
      },
      {
        classes: ['line', 'highlighted'],
        text: 'const c = 3',
      },
      {
        classes: ['line'],
        text: 'const d = 4',
      },
    ])

    const sequential = getHastInfo(await codeToHast([
      '// [!code highlight:start]',
      'const a = 1',
      '// [!code highlight:end]',
      'const b = 2',
      '// [!code highlight:start]',
      'const c = 3',
      'const d = 4',
      '// [!code highlight:end]',
    ].join('\n'), {
      lang: 'js',
      theme: 'github-dark',
      transformers: [
        transformerNotationHighlight(),
      ],
    }))

    expect(sequential.lines).toEqual([
      {
        classes: ['line', 'highlighted'],
        text: 'const a = 1',
      },
      {
        classes: ['line'],
        text: 'const b = 2',
      },
      {
        classes: ['line', 'highlighted'],
        text: 'const c = 3',
      },
      {
        classes: ['line', 'highlighted'],
        text: 'const d = 4',
      },
    ])
  })

  it('supports matchAlgorithm v1 for standalone and inline :start / :end', async () => {
    const standalone = getHastInfo(await codeToHast([
      'const a = 1',
      '// [!code highlight:start]',
      'const b = 2',
      'const c = 3',
      '// [!code highlight:end]',
      'const d = 4',
    ].join('\n'), {
      lang: 'js',
      theme: 'github-dark',
      transformers: [
        transformerNotationHighlight({ matchAlgorithm: 'v1' }),
      ],
    }))

    expect(standalone.preClasses).toContain('has-highlighted')
    expect(standalone.lines).toEqual([
      {
        classes: ['line'],
        text: 'const a = 1',
      },
      {
        classes: ['line', 'highlighted'],
        text: 'const b = 2',
      },
      {
        classes: ['line', 'highlighted'],
        text: 'const c = 3',
      },
      {
        classes: ['line'],
        text: 'const d = 4',
      },
    ])

    const inline = getHastInfo(await codeToHast([
      'const a = 1',
      'const b = 2 // [!code highlight:start]',
      'const c = 3 // [!code highlight:end]',
      'const d = 4',
    ].join('\n'), {
      lang: 'js',
      theme: 'github-dark',
      transformers: [
        transformerNotationHighlight({ matchAlgorithm: 'v1' }),
      ],
    }))

    expect(inline.lines.map(l => ({
      classes: l.classes,
      text: l.text.trim(),
    }))).toEqual([
      {
        classes: ['line'],
        text: 'const a = 1',
      },
      {
        classes: ['line', 'highlighted'],
        text: 'const b = 2',
      },
      {
        classes: ['line', 'highlighted'],
        text: 'const c = 3',
      },
      {
        classes: ['line'],
        text: 'const d = 4',
      },
    ])
  })

  it('supports removeEmptyLines: false in both v3 and v1', async () => {
    const code = [
      '// [!code highlight:start]',
      'const a = 1',
      '// [!code highlight:end]',
      'const b = 2',
    ].join('\n')

    for (const matchAlgorithm of ['v3', 'v1'] as const) {
      const info = getHastInfo(await codeToHast(code, {
        lang: 'js',
        theme: 'github-dark',
        transformers: [
          transformerNotationHighlight({ matchAlgorithm, removeEmptyLines: false }),
        ],
      }))

      expect(info.lines).toEqual([
        {
          classes: ['line', 'highlighted'],
          text: '',
        },
        {
          classes: ['line', 'highlighted'],
          text: 'const a = 1',
        },
        {
          classes: ['line', 'highlighted'],
          text: '',
        },
        {
          classes: ['line'],
          text: 'const b = 2',
        },
      ])
    }
  })

  it('handles unmatched :start (clamps to EOF), stray :end (ignored & stripped), and empty blocks', async () => {
    const unclosed = getHastInfo(await codeToHast([
      'const a = 1',
      '// [!code highlight:start]',
      'const b = 2',
      'const c = 3',
    ].join('\n'), {
      lang: 'js',
      theme: 'github-dark',
      transformers: [
        transformerNotationHighlight({ classActiveCode: 'has-hl-code' }),
      ],
    }))

    expect(unclosed.preClasses).toContain('has-highlighted')
    expect(unclosed.codeClasses).toContain('has-hl-code')
    expect(unclosed.lines).toEqual([
      {
        classes: ['line'],
        text: 'const a = 1',
      },
      {
        classes: ['line', 'highlighted'],
        text: 'const b = 2',
      },
      {
        classes: ['line', 'highlighted'],
        text: 'const c = 3',
      },
    ])

    const unclosedAtEof = getHastInfo(await codeToHast([
      'const a = 1',
      '// [!code highlight:start]',
    ].join('\n'), {
      lang: 'js',
      theme: 'github-dark',
      transformers: [
        transformerNotationHighlight(),
      ],
    }))

    expect(unclosedAtEof.preClasses).not.toContain('has-highlighted')
    expect(unclosedAtEof.lines).toEqual([
      {
        classes: ['line'],
        text: 'const a = 1',
      },
    ])

    const strayEnd = getHastInfo(await codeToHast([
      'const a = 1',
      '// [!code highlight:end]',
      'const b = 2',
    ].join('\n'), {
      lang: 'js',
      theme: 'github-dark',
      transformers: [
        transformerNotationHighlight({ classActiveCode: 'has-hl-code' }),
      ],
    }))

    expect(strayEnd.preClasses).not.toContain('has-highlighted')
    expect(strayEnd.codeClasses).not.toContain('has-hl-code')
    expect(strayEnd.lines).toEqual([
      {
        classes: ['line'],
        text: 'const a = 1',
      },
      {
        classes: ['line'],
        text: 'const b = 2',
      },
    ])

    const strayEndBeforeValid = getHastInfo(await codeToHast([
      '// [!code highlight:end]',
      'const a = 1',
      '// [!code highlight:start]',
      'const b = 2',
      '// [!code highlight:end]',
    ].join('\n'), {
      lang: 'js',
      theme: 'github-dark',
      transformers: [
        transformerNotationHighlight(),
      ],
    }))

    expect(strayEndBeforeValid.lines).toEqual([
      {
        classes: ['line'],
        text: 'const a = 1',
      },
      {
        classes: ['line', 'highlighted'],
        text: 'const b = 2',
      },
    ])

    const emptyBlock = getHastInfo(await codeToHast([
      'const a = 1',
      '// [!code focus:start]',
      '// [!code focus:end]',
      'const b = 2',
    ].join('\n'), {
      lang: 'js',
      theme: 'github-dark',
      transformers: [
        transformerNotationFocus(),
      ],
    }))

    expect(emptyBlock.preClasses).not.toContain('has-focused')
    expect(emptyBlock.lines).toEqual([
      {
        classes: ['line'],
        text: 'const a = 1',
      },
      {
        classes: ['line'],
        text: 'const b = 2',
      },
    ])
  })

  it('does not leak unclosed :start state when reusing the same transformer instance', async () => {
    const sharedTransformer = transformerNotationHighlight()

    const first = getHastInfo(await codeToHast(
      '// [!code highlight:start]\nconst a = 1',
      {
        lang: 'js',
        theme: 'github-dark',
        transformers: [sharedTransformer],
      },
    ))
    expect(first.lines).toEqual([
      {
        classes: ['line', 'highlighted'],
        text: 'const a = 1',
      },
    ])

    const second = getHastInfo(await codeToHast(
      'const b = 2\n// [!code highlight:end]\nconst c = 3',
      {
        lang: 'js',
        theme: 'github-dark',
        transformers: [sharedTransformer],
      },
    ))
    expect(second.preClasses).not.toContain('has-highlighted')
    expect(second.lines).toEqual([
      {
        classes: ['line'],
        text: 'const b = 2',
      },
      {
        classes: ['line'],
        text: 'const c = 3',
      },
    ])
  })

  it('respects escaped :start / :end notations with transformerRemoveNotationEscape', async () => {
    const code = [
      '// [\\!code highlight:start]',
      'const a = 1',
      '// [\\!code highlight:end]',
    ].join('\n')

    const html = await codeToHtml(code, {
      lang: 'js',
      theme: 'github-dark',
      transformers: [
        transformerNotationHighlight(),
        transformerRemoveNotationEscape(),
      ],
    })

    expect(html).not.toContain('has-highlighted')
    expect(html).not.toContain('line highlighted')
    expect(html).toContain('[!code highlight:start]')
    expect(html).toContain('[!code highlight:end]')
    expect(html).not.toContain('[\\!code')
  })

  it('works with visible comment lines, case-insensitive :START/:END, JSX, XML, YAML, and rose-pine multi-token comments', async () => {
    const yamlComment = getHastInfo(await codeToHast([
      '# header # [!code highlight:start]',
      'foo: 1',
      '# footer # [!code highlight:end]',
      'bar: 2',
    ].join('\n'), {
      lang: 'yaml',
      theme: 'github-dark',
      transformers: [
        transformerNotationHighlight(),
      ],
    }))
    expect(yamlComment.lines.map(l => ({
      classes: l.classes,
      text: l.text.trim(),
    }))).toEqual([
      {
        classes: ['line', 'highlighted'],
        text: '# header',
      },
      {
        classes: ['line', 'highlighted'],
        text: 'foo: 1',
      },
      {
        classes: ['line', 'highlighted'],
        text: '# footer',
      },
      {
        classes: ['line'],
        text: 'bar: 2',
      },
    ])

    const uppercase = getHastInfo(await codeToHast([
      '// [!code highlight:START]',
      'const a = 1',
      '// [!code highlight:END]',
    ].join('\n'), {
      lang: 'js',
      theme: 'github-dark',
      transformers: [
        transformerNotationHighlight(),
      ],
    }))
    expect(uppercase.lines).toEqual([
      {
        classes: ['line', 'highlighted'],
        text: 'const a = 1',
      },
    ])

    const jsx = getHastInfo(await codeToHast([
      '<div>',
      '  {/* [!code highlight:start] */}',
      '  <span>a</span>',
      '  <span>b</span>',
      '  {/* [!code highlight:end] */}',
      '</div>',
    ].join('\n'), {
      lang: 'jsx',
      theme: 'github-dark',
      transformers: [
        transformerNotationHighlight(),
      ],
    }))
    expect(jsx.lines).toEqual([
      {
        classes: ['line'],
        text: '<div>',
      },
      {
        classes: ['line', 'highlighted'],
        text: '  <span>a</span>',
      },
      {
        classes: ['line', 'highlighted'],
        text: '  <span>b</span>',
      },
      {
        classes: ['line'],
        text: '</div>',
      },
    ])

    const xml = getHastInfo(await codeToHast([
      '<!-- [!code --:start] -->',
      '<a />',
      '<b />',
      '<!-- [!code --:end] -->',
      '<c />',
    ].join('\n'), {
      lang: 'xml',
      theme: 'vitesse-light',
      transformers: [
        transformerNotationDiff(),
      ],
    }))
    expect(xml.lines).toEqual([
      {
        classes: ['line', 'diff', 'remove'],
        text: '<a />',
      },
      {
        classes: ['line', 'diff', 'remove'],
        text: '<b />',
      },
      {
        classes: ['line'],
        text: '<c />',
      },
    ])

    using highlighter = await createHighlighter({
      themes: ['rose-pine'],
      langs: ['yaml'],
    })
    const rosePine = getHastInfo(highlighter.codeToHast([
      '# [!code highlight:start]',
      'foo: 1',
      'bar: 2',
      '# [!code highlight:end]',
      'baz: 3',
    ].join('\n'), {
      lang: 'yaml',
      theme: 'rose-pine',
      transformers: [
        transformerNotationHighlight(),
      ],
    }))
    expect(rosePine.lines).toEqual([
      {
        classes: ['line', 'highlighted'],
        text: 'foo: 1',
      },
      {
        classes: ['line', 'highlighted'],
        text: 'bar: 2',
      },
      {
        classes: ['line'],
        text: 'baz: 3',
      },
    ])
  })

  it('coexists with existing single-line and :N notations in the same block', async () => {
    const info = getHastInfo(await codeToHast([
      'const a = 1 // [!code highlight]',
      'const b = 2',
      '// [!code highlight:2]',
      'const c = 3',
      'const d = 4',
      'const e = 5',
      '// [!code highlight:start]',
      'const f = 6',
      'const g = 7',
      '// [!code highlight:end]',
      'const h = 8',
    ].join('\n'), {
      lang: 'js',
      theme: 'github-dark',
      transformers: [
        transformerNotationHighlight(),
      ],
    }))

    expect(info.lines.map(l => ({
      classes: l.classes,
      text: l.text.trim(),
    }))).toEqual([
      {
        classes: ['line', 'highlighted'],
        text: 'const a = 1',
      },
      {
        classes: ['line'],
        text: 'const b = 2',
      },
      {
        classes: ['line', 'highlighted'],
        text: 'const c = 3',
      },
      {
        classes: ['line', 'highlighted'],
        text: 'const d = 4',
      },
      {
        classes: ['line'],
        text: 'const e = 5',
      },
      {
        classes: ['line', 'highlighted'],
        text: 'const f = 6',
      },
      {
        classes: ['line', 'highlighted'],
        text: 'const g = 7',
      },
      {
        classes: ['line'],
        text: 'const h = 8',
      },
    ])
  })
})
