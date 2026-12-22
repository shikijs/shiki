import type { Element, ElementContent, Root } from 'hast'
import { codeToHast, codeToHtml, createHighlighter } from 'shiki'
import { describe, expect, it } from 'vitest'
import {
  transformerNotationDiff,
  transformerNotationFold,
  transformerNotationHighlight,
  transformerRemoveLineBreak,
  transformerRemoveNotationEscape,
  transformerRenderIndentGuides,
  transformerRenderLineNumber,
  transformerRenderWhitespace,
} from '../src'

type FoldTreeNode
  = | { type: 'newline' }
    | { type: 'line', classes: string[], text: string }
    | {
      type: 'details'
      classes: string[]
      open: boolean
      summaryClasses: string[]
      label: string
      children: FoldTreeNode[]
    }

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

function toFoldTree(children: ElementContent[]): FoldTreeNode[] {
  return children.map((child): FoldTreeNode => {
    if (child.type === 'text' && child.value === '\n')
      return { type: 'newline' }
    if (child.type === 'element' && child.tagName === 'details') {
      const [summary, ...rest] = child.children
      if (summary?.type !== 'element' || summary.tagName !== 'summary')
        throw new Error('Expected <summary> as first child of <details>')
      return {
        type: 'details',
        classes: getClasses(child),
        open: Boolean(child.properties?.open),
        summaryClasses: getClasses(summary),
        label: summary.children.map(extractText).join(''),
        children: toFoldTree(rest),
      }
    }
    if (child.type === 'element') {
      return {
        type: 'line',
        classes: getClasses(child),
        text: child.children.map(extractText).join(''),
      }
    }
    throw new Error(`Unexpected node: ${JSON.stringify(child)}`)
  })
}

function getCodeInfo(root: Root): {
  preClasses: string[]
  codeClasses: string[]
  tree: FoldTreeNode[]
} {
  const pre = root.children[0] as Element
  const code = pre.children[0] as Element
  return {
    preClasses: getClasses(pre),
    codeClasses: getClasses(code),
    tree: toFoldTree(code.children),
  }
}

describe('transformerNotationFold', () => {
  it('supports standalone Shiki :start and :end with optional label', async () => {
    const code = [
      'const a = 1',
      '// [!code fold:start] Imports',
      'const b = 2',
      'const c = 3',
      '// [!code fold:end]',
      'const d = 4',
    ].join('\n')

    const hast = await codeToHast(code, {
      lang: 'ts',
      theme: 'github-dark',
      transformers: [
        transformerNotationFold(),
      ],
    })
    const info = getCodeInfo(hast)

    expect(info.preClasses).toContain('has-fold')
    expect(info.tree).toEqual([
      {
        type: 'line',
        classes: ['line'],
        text: 'const a = 1',
      },
      {
        type: 'details',
        classes: ['fold'],
        open: true,
        summaryClasses: ['fold-summary'],
        label: 'Imports',
        children: [
          {
            type: 'line',
            classes: ['line'],
            text: 'const b = 2',
          },
          { type: 'newline' },
          {
            type: 'line',
            classes: ['line'],
            text: 'const c = 3',
          },
        ],
      },
      {
        type: 'line',
        classes: ['line'],
        text: 'const d = 4',
      },
    ])

    const html = await codeToHtml(code, {
      lang: 'ts',
      theme: 'github-dark',
      transformers: [
        transformerNotationFold(),
      ],
    })
    expect(html).toContain('<details class="fold" open><summary class="fold-summary">Imports</summary>')
    expect(html).not.toContain('[!code fold')
  })

  it('supports standalone :start / :end without a label', async () => {
    const code = [
      '// [!code fold:start]',
      'const a = 1',
      '// [!code fold:end]',
    ].join('\n')

    const info = getCodeInfo(await codeToHast(code, {
      lang: 'ts',
      theme: 'github-dark',
      transformers: [
        transformerNotationFold(),
      ],
    }))

    expect(info.preClasses).toContain('has-fold')
    expect(info.tree).toEqual([
      {
        type: 'details',
        classes: ['fold'],
        open: true,
        summaryClasses: ['fold-summary'],
        label: '',
        children: [
          {
            type: 'line',
            classes: ['line'],
            text: 'const a = 1',
          },
        ],
      },
    ])

    const html = await codeToHtml(code, {
      lang: 'ts',
      theme: 'github-dark',
      transformers: [
        transformerNotationFold(),
      ],
    })
    expect(html).toContain('<summary class="fold-summary"></summary>')
  })

  it('supports counted [!code fold:N] and bare [!code fold] with optional label', async () => {
    const code = [
      '// [!code fold:2] Helpers',
      'const a = 1',
      'const b = 2',
      'const c = 3',
      '// [!code fold] Single',
      'const d = 4',
    ].join('\n')

    const info = getCodeInfo(await codeToHast(code, {
      lang: 'ts',
      theme: 'github-dark',
      transformers: [
        transformerNotationFold(),
      ],
    }))

    expect(info.tree).toEqual([
      {
        type: 'details',
        classes: ['fold'],
        open: true,
        summaryClasses: ['fold-summary'],
        label: 'Helpers',
        children: [
          {
            type: 'line',
            classes: ['line'],
            text: 'const a = 1',
          },
          { type: 'newline' },
          {
            type: 'line',
            classes: ['line'],
            text: 'const b = 2',
          },
        ],
      },
      {
        type: 'line',
        classes: ['line'],
        text: 'const c = 3',
      },
      {
        type: 'details',
        classes: ['fold'],
        open: true,
        summaryClasses: ['fold-summary'],
        label: 'Single',
        children: [
          {
            type: 'line',
            classes: ['line'],
            text: 'const d = 4',
          },
        ],
      },
    ])
  })

  it('supports matchAlgorithm v1 vs v3 for counted folds', async () => {
    const code = [
      '// [!code fold:2] Group',
      'const a = 1',
      'const b = 2',
      'const c = 3',
    ].join('\n')

    const v3 = getCodeInfo(await codeToHast(code, {
      lang: 'ts',
      theme: 'github-dark',
      transformers: [
        transformerNotationFold({ matchAlgorithm: 'v3' }),
      ],
    }))
    expect(v3.tree).toEqual([
      {
        type: 'details',
        classes: ['fold'],
        open: true,
        summaryClasses: ['fold-summary'],
        label: 'Group',
        children: [
          {
            type: 'line',
            classes: ['line'],
            text: 'const a = 1',
          },
          { type: 'newline' },
          {
            type: 'line',
            classes: ['line'],
            text: 'const b = 2',
          },
        ],
      },
      {
        type: 'line',
        classes: ['line'],
        text: 'const c = 3',
      },
    ])

    const v1 = getCodeInfo(await codeToHast(code, {
      lang: 'ts',
      theme: 'github-dark',
      transformers: [
        transformerNotationFold({ matchAlgorithm: 'v1' }),
      ],
    }))
    expect(v1.tree).toEqual([
      {
        type: 'details',
        classes: ['fold'],
        open: true,
        summaryClasses: ['fold-summary'],
        label: 'Group',
        children: [
          {
            type: 'line',
            classes: ['line'],
            text: 'const a = 1',
          },
        ],
      },
      {
        type: 'line',
        classes: ['line'],
        text: 'const b = 2',
      },
      { type: 'newline' },
      {
        type: 'line',
        classes: ['line'],
        text: 'const c = 3',
      },
    ])
  })

  it('supports #region / #endregion syntax and matchRegion: false option', async () => {
    const code = [
      '// #region Variables',
      'const a = 1',
      'const b = 2',
      '// #endregion Variables',
      '//#region Compact',
      'const c = 3',
      '//#endregion',
    ].join('\n')

    const enabled = getCodeInfo(await codeToHast(code, {
      lang: 'ts',
      theme: 'github-dark',
      transformers: [
        transformerNotationFold(),
      ],
    }))

    expect(enabled.preClasses).toContain('has-fold')
    expect(enabled.tree).toEqual([
      {
        type: 'details',
        classes: ['fold'],
        open: true,
        summaryClasses: ['fold-summary'],
        label: 'Variables',
        children: [
          {
            type: 'line',
            classes: ['line'],
            text: 'const a = 1',
          },
          { type: 'newline' },
          {
            type: 'line',
            classes: ['line'],
            text: 'const b = 2',
          },
        ],
      },
      {
        type: 'details',
        classes: ['fold'],
        open: true,
        summaryClasses: ['fold-summary'],
        label: 'Compact',
        children: [
          {
            type: 'line',
            classes: ['line'],
            text: 'const c = 3',
          },
        ],
      },
    ])

    const disabled = getCodeInfo(await codeToHast(code, {
      lang: 'ts',
      theme: 'github-dark',
      transformers: [
        transformerNotationFold({ matchRegion: false }),
      ],
    }))

    expect(disabled.preClasses).not.toContain('has-fold')
    expect(disabled.tree.filter(n => n.type === 'details')).toHaveLength(0)
    expect(disabled.tree.filter(n => n.type === 'line')).toHaveLength(7)
  })

  it('supports nested folds (including mixed Shiki + #region and shared boundaries)', async () => {
    const code = [
      '// [!code fold:start] outer',
      'let a = 1',
      '// #region middle',
      'let b = 2',
      '// [!code fold:start] inner',
      'let c = 3',
      '// [!code fold:end]',
      '// #endregion',
      'let d = 4',
      '// [!code fold:end]',
      'console.log(a, b, c, d)',
    ].join('\n')

    const info = getCodeInfo(await codeToHast(code, {
      lang: 'ts',
      theme: 'github-dark',
      transformers: [
        transformerNotationFold(),
      ],
    }))

    expect(info.tree).toEqual([
      {
        type: 'details',
        classes: ['fold'],
        open: true,
        summaryClasses: ['fold-summary'],
        label: 'outer',
        children: [
          {
            type: 'line',
            classes: ['line'],
            text: 'let a = 1',
          },
          {
            type: 'details',
            classes: ['fold'],
            open: true,
            summaryClasses: ['fold-summary'],
            label: 'middle',
            children: [
              {
                type: 'line',
                classes: ['line'],
                text: 'let b = 2',
              },
              {
                type: 'details',
                classes: ['fold'],
                open: true,
                summaryClasses: ['fold-summary'],
                label: 'inner',
                children: [
                  {
                    type: 'line',
                    classes: ['line'],
                    text: 'let c = 3',
                  },
                ],
              },
            ],
          },
          {
            type: 'line',
            classes: ['line'],
            text: 'let d = 4',
          },
        ],
      },
      {
        type: 'line',
        classes: ['line'],
        text: 'console.log(a, b, c, d)',
      },
    ])

    // Shared start and end lines
    const shared = getCodeInfo(await codeToHast([
      '// [!code fold:start] outer',
      '// [!code fold:start] inner',
      'const x = 1',
      '// [!code fold:end]',
      '// [!code fold:end]',
    ].join('\n'), {
      lang: 'ts',
      theme: 'github-dark',
      transformers: [
        transformerNotationFold(),
      ],
    }))

    expect(shared.tree).toEqual([
      {
        type: 'details',
        classes: ['fold'],
        open: true,
        summaryClasses: ['fold-summary'],
        label: 'outer',
        children: [
          {
            type: 'details',
            classes: ['fold'],
            open: true,
            summaryClasses: ['fold-summary'],
            label: 'inner',
            children: [
              {
                type: 'line',
                classes: ['line'],
                text: 'const x = 1',
              },
            ],
          },
        ],
      },
    ])
  })

  it('supports inline trailing comments without stripping code or mangling comment prefixes', async () => {
    const code = [
      'function setup() { // [!code fold:start] Setup',
      '  const a = 1 // keep this comment',
      '  const b = 2 // keep prefix // [!code fold:1] Inner',
      '} // [!code fold:end]',
    ].join('\n')

    const info = getCodeInfo(await codeToHast(code, {
      lang: 'ts',
      theme: 'github-dark',
      transformers: [
        transformerNotationFold(),
      ],
    }))

    expect(info.tree).toEqual([
      {
        type: 'details',
        classes: ['fold'],
        open: true,
        summaryClasses: ['fold-summary'],
        label: 'Setup',
        children: [
          {
            type: 'line',
            classes: ['line'],
            text: 'function setup() { ',
          },
          { type: 'newline' },
          {
            type: 'line',
            classes: ['line'],
            text: '  const a = 1 // keep this comment',
          },
          {
            type: 'details',
            classes: ['fold'],
            open: true,
            summaryClasses: ['fold-summary'],
            label: 'Inner',
            children: [
              {
                type: 'line',
                classes: ['line'],
                text: '  const b = 2 // keep prefix',
              },
            ],
          },
          {
            type: 'line',
            classes: ['line'],
            text: '} ',
          },
        ],
      },
    ])
  })

  it('works across comment syntaxes (CSS, HTML, JSX, Python, SQL) without leaking delimiters into labels', async () => {
    const css = getCodeInfo(await codeToHast([
      '/* [!code fold:start] Reset styles */',
      'body { margin: 0; }',
      '/* [!code fold:end] */',
      '/* #region Typography */',
      'h1 { font-size: 2rem; }',
      '/* #endregion */',
    ].join('\n'), {
      lang: 'css',
      theme: 'github-dark',
      transformers: [
        transformerNotationFold(),
      ],
    }))
    expect(css.tree).toEqual([
      {
        type: 'details',
        classes: ['fold'],
        open: true,
        summaryClasses: ['fold-summary'],
        label: 'Reset styles',
        children: [
          {
            type: 'line',
            classes: ['line'],
            text: 'body { margin: 0; }',
          },
        ],
      },
      {
        type: 'details',
        classes: ['fold'],
        open: true,
        summaryClasses: ['fold-summary'],
        label: 'Typography',
        children: [
          {
            type: 'line',
            classes: ['line'],
            text: 'h1 { font-size: 2rem; }',
          },
        ],
      },
    ])

    const html = getCodeInfo(await codeToHast([
      '<!-- [!code fold:start] Header -->',
      '<header>Hi</header>',
      '<!-- [!code fold:end] -->',
      '<!-- #region Footer -->',
      '<footer>Bye</footer>',
      '<!-- #endregion -->',
    ].join('\n'), {
      lang: 'html',
      theme: 'github-dark',
      transformers: [
        transformerNotationFold(),
      ],
    }))
    expect(html.tree).toEqual([
      {
        type: 'details',
        classes: ['fold'],
        open: true,
        summaryClasses: ['fold-summary'],
        label: 'Header',
        children: [
          {
            type: 'line',
            classes: ['line'],
            text: '<header>Hi</header>',
          },
        ],
      },
      {
        type: 'details',
        classes: ['fold'],
        open: true,
        summaryClasses: ['fold-summary'],
        label: 'Footer',
        children: [
          {
            type: 'line',
            classes: ['line'],
            text: '<footer>Bye</footer>',
          },
        ],
      },
    ])

    const jsx = getCodeInfo(await codeToHast([
      '<div>',
      '  {/* [!code fold:start] Nav */}',
      '  <nav>Links</nav>',
      '  {/* [!code fold:end] */}',
      '  {/* #region Main */}',
      '  <main>Body</main>',
      '  {/* #endregion */}',
      '</div>',
    ].join('\n'), {
      lang: 'tsx',
      theme: 'github-dark',
      transformers: [
        transformerNotationFold(),
      ],
    }))
    expect(jsx.tree).toEqual([
      {
        type: 'line',
        classes: ['line'],
        text: '<div>',
      },
      {
        type: 'details',
        classes: ['fold'],
        open: true,
        summaryClasses: ['fold-summary'],
        label: 'Nav',
        children: [
          {
            type: 'line',
            classes: ['line'],
            text: '  <nav>Links</nav>',
          },
        ],
      },
      {
        type: 'details',
        classes: ['fold'],
        open: true,
        summaryClasses: ['fold-summary'],
        label: 'Main',
        children: [
          {
            type: 'line',
            classes: ['line'],
            text: '  <main>Body</main>',
          },
        ],
      },
      {
        type: 'line',
        classes: ['line'],
        text: '</div>',
      },
    ])

    const python = getCodeInfo(await codeToHast([
      '# #region Helpers',
      'def add(a, b):',
      '    return a + b',
      '# #endregion',
      '#region Constants',
      'PI = 3.14',
      '#endregion',
      '# region not a fold',
      '# regional setting',
    ].join('\n'), {
      lang: 'python',
      theme: 'github-dark',
      transformers: [
        transformerNotationFold(),
      ],
    }))
    expect(python.tree).toEqual([
      {
        type: 'details',
        classes: ['fold'],
        open: true,
        summaryClasses: ['fold-summary'],
        label: 'Helpers',
        children: [
          {
            type: 'line',
            classes: ['line'],
            text: 'def add(a, b):',
          },
          { type: 'newline' },
          {
            type: 'line',
            classes: ['line'],
            text: '    return a + b',
          },
        ],
      },
      {
        type: 'details',
        classes: ['fold'],
        open: true,
        summaryClasses: ['fold-summary'],
        label: 'Constants',
        children: [
          {
            type: 'line',
            classes: ['line'],
            text: 'PI = 3.14',
          },
        ],
      },
      {
        type: 'line',
        classes: ['line'],
        text: '# region not a fold',
      },
      { type: 'newline' },
      {
        type: 'line',
        classes: ['line'],
        text: '# regional setting',
      },
    ])

    const sql = getCodeInfo(await codeToHast([
      '-- [!code fold:start] Query',
      'SELECT * FROM users;',
      '-- [!code fold:end]',
    ].join('\n'), {
      lang: 'sql',
      theme: 'github-dark',
      transformers: [
        transformerNotationFold(),
      ],
    }))
    expect(sql.tree).toEqual([
      {
        type: 'details',
        classes: ['fold'],
        open: true,
        summaryClasses: ['fold-summary'],
        label: 'Query',
        children: [
          {
            type: 'line',
            classes: ['line'],
            text: 'SELECT * FROM users;',
          },
        ],
      },
    ])
  })

  it('works with multi-token comment themes like rose-pine', async () => {
    using highlighter = await createHighlighter({
      themes: ['rose-pine'],
      langs: ['javascript', 'yaml'],
    })

    const jsInfo = getCodeInfo(highlighter.codeToHast([
      '// #region Vars',
      'const a = 1',
      '// #endregion',
      '// [!code fold:1] Next',
      'const b = 2',
    ].join('\n'), {
      lang: 'javascript',
      theme: 'rose-pine',
      transformers: [
        transformerNotationFold(),
      ],
    }))

    expect(jsInfo.tree).toEqual([
      {
        type: 'details',
        classes: ['fold'],
        open: true,
        summaryClasses: ['fold-summary'],
        label: 'Vars',
        children: [
          {
            type: 'line',
            classes: ['line'],
            text: 'const a = 1',
          },
        ],
      },
      {
        type: 'details',
        classes: ['fold'],
        open: true,
        summaryClasses: ['fold-summary'],
        label: 'Next',
        children: [
          {
            type: 'line',
            classes: ['line'],
            text: 'const b = 2',
          },
        ],
      },
    ])

    const yamlInfo = getCodeInfo(highlighter.codeToHast([
      '# #region Config',
      'port: 3000',
      '# #endregion',
    ].join('\n'), {
      lang: 'yaml',
      theme: 'rose-pine',
      transformers: [
        transformerNotationFold(),
      ],
    }))

    expect(yamlInfo.tree).toEqual([
      {
        type: 'details',
        classes: ['fold'],
        open: true,
        summaryClasses: ['fold-summary'],
        label: 'Config',
        children: [
          {
            type: 'line',
            classes: ['line'],
            text: 'port: 3000',
          },
        ],
      },
    ])
  })

  it('supports defaultOpen, custom classes, and classActivePre / classActiveCode', async () => {
    const code = [
      '// [!code fold:start] Section',
      'const a = 1',
      '// [!code fold:end]',
    ].join('\n')

    const html = await codeToHtml(code, {
      lang: 'ts',
      theme: 'github-dark',
      transformers: [
        transformerNotationFold({
          defaultOpen: false,
          classFold: 'my-fold',
          classFoldSummary: 'my-summary',
          classActivePre: 'pre-folded',
          classActiveCode: 'code-folded',
        }),
      ],
    })

    expect(html).toContain('pre-folded')
    expect(html).toContain('<code class="code-folded">')
    expect(html).toContain('<details class="my-fold"><summary class="my-summary">Section</summary>')
    expect(html).not.toContain(' open>')
  })

  it('supports removeEmptyLines: false', async () => {
    const code = [
      '// [!code fold:start] Kept',
      'const a = 1',
      '// [!code fold:end]',
      'const b = 2',
    ].join('\n')

    const info = getCodeInfo(await codeToHast(code, {
      lang: 'ts',
      theme: 'github-dark',
      transformers: [
        transformerNotationFold({ removeEmptyLines: false }),
      ],
    }))

    expect(info.tree).toEqual([
      {
        type: 'details',
        classes: ['fold'],
        open: true,
        summaryClasses: ['fold-summary'],
        label: 'Kept',
        children: [
          {
            type: 'line',
            classes: ['line'],
            text: '',
          },
          { type: 'newline' },
          {
            type: 'line',
            classes: ['line'],
            text: 'const a = 1',
          },
          { type: 'newline' },
          {
            type: 'line',
            classes: ['line'],
            text: '',
          },
        ],
      },
      {
        type: 'line',
        classes: ['line'],
        text: 'const b = 2',
      },
    ])
  })

  it('handles edge cases: empty regions, fold:0, unclosed start, stray end, label whitespace, false positives, and instance reuse', async () => {
    // Empty fold region
    const empty = getCodeInfo(await codeToHast([
      'const a = 1',
      '// [!code fold:start] Empty',
      '// [!code fold:end]',
      'const b = 2',
    ].join('\n'), {
      lang: 'ts',
      theme: 'github-dark',
      transformers: [
        transformerNotationFold(),
      ],
    }))
    expect(empty.preClasses).not.toContain('has-fold')
    expect(empty.tree).toEqual([
      {
        type: 'line',
        classes: ['line'],
        text: 'const a = 1',
      },
      { type: 'newline' },
      {
        type: 'line',
        classes: ['line'],
        text: 'const b = 2',
      },
    ])

    // fold:0
    const zero = getCodeInfo(await codeToHast([
      '// [!code fold:0] Zero',
      'const a = 1',
    ].join('\n'), {
      lang: 'ts',
      theme: 'github-dark',
      transformers: [
        transformerNotationFold(),
      ],
    }))
    expect(zero.preClasses).not.toContain('has-fold')
    expect(zero.tree).toEqual([
      {
        type: 'line',
        classes: ['line'],
        text: 'const a = 1',
      },
    ])

    // Unclosed start clamps to EOF
    const unclosed = getCodeInfo(await codeToHast([
      'const a = 1',
      '// [!code fold:start]   Trimmed [label]   ',
      'const b = 2',
      'const c = 3',
    ].join('\n'), {
      lang: 'ts',
      theme: 'github-dark',
      transformers: [
        transformerNotationFold(),
      ],
    }))
    expect(unclosed.preClasses).toContain('has-fold')
    expect(unclosed.tree).toEqual([
      {
        type: 'line',
        classes: ['line'],
        text: 'const a = 1',
      },
      {
        type: 'details',
        classes: ['fold'],
        open: true,
        summaryClasses: ['fold-summary'],
        label: 'Trimmed [label]',
        children: [
          {
            type: 'line',
            classes: ['line'],
            text: 'const b = 2',
          },
          { type: 'newline' },
          {
            type: 'line',
            classes: ['line'],
            text: 'const c = 3',
          },
        ],
      },
    ])

    // Unclosed start at EOF -> empty, no fold
    const unclosedEof = getCodeInfo(await codeToHast([
      'const a = 1',
      '// [!code fold:start] Trailing',
    ].join('\n'), {
      lang: 'ts',
      theme: 'github-dark',
      transformers: [
        transformerNotationFold(),
      ],
    }))
    expect(unclosedEof.preClasses).not.toContain('has-fold')
    expect(unclosedEof.tree).toEqual([
      {
        type: 'line',
        classes: ['line'],
        text: 'const a = 1',
      },
    ])

    // Stray end markers ignored & stripped
    const stray = getCodeInfo(await codeToHast([
      '// [!code fold:end]',
      'const a = 1',
      '// #endregion',
    ].join('\n'), {
      lang: 'ts',
      theme: 'github-dark',
      transformers: [
        transformerNotationFold(),
      ],
    }))
    expect(stray.preClasses).not.toContain('has-fold')
    expect(stray.tree).toEqual([
      {
        type: 'line',
        classes: ['line'],
        text: 'const a = 1',
      },
    ])

    // Non-region comments & string literals are not matched
    const nonRegion = getCodeInfo(await codeToHast([
      '// mention #region in prose',
      '// #regional settings',
      'const s = "#region"',
    ].join('\n'), {
      lang: 'ts',
      theme: 'github-dark',
      transformers: [
        transformerNotationFold(),
      ],
    }))
    expect(nonRegion.preClasses).not.toContain('has-fold')
    expect(nonRegion.tree.filter(n => n.type === 'line').map(n => n.text)).toEqual([
      '// mention #region in prose',
      '// #regional settings',
      'const s = "#region"',
    ])

    // Reusing the same transformer instance does not leak state
    const sharedTransformer = transformerNotationFold()
    await codeToHast('// [!code fold:start] First\nconst a = 1', {
      lang: 'ts',
      theme: 'github-dark',
      transformers: [sharedTransformer],
    })
    const second = getCodeInfo(await codeToHast('const b = 2', {
      lang: 'ts',
      theme: 'github-dark',
      transformers: [sharedTransformer],
    }))
    expect(second.preClasses).not.toContain('has-fold')
    expect(second.tree).toEqual([
      {
        type: 'line',
        classes: ['line'],
        text: 'const b = 2',
      },
    ])
  })

  it('guards structure: inline without corrupting inline output', async () => {
    const code = [
      '// [!code fold:start] Inline',
      'const a = 1',
      '// [!code fold:end]',
    ].join('\n')

    const html = await codeToHtml(code, {
      lang: 'ts',
      theme: 'github-dark',
      structure: 'inline',
      transformers: [
        transformerNotationFold(),
      ],
    })

    expect(html).not.toContain('<details')
    expect(html).not.toContain('<summary')
    expect(html).toContain('<br>')
  })

  it('interoperates cleanly with notation highlight, diff, removeLineBreak, renderWhitespace, indentGuides, lineNumber, and removeNotationEscape in any order', async () => {
    const code = [
      '// [!code fold:start] Body',
      '  // [!code highlight]',
      '  const a = 1 // [!code ++]',
      '  const b = 2',
      '// [!code fold:end]',
    ].join('\n')

    const foldFirst = await codeToHtml(code, {
      lang: 'ts',
      theme: 'github-dark',
      transformers: [
        transformerNotationFold(),
        transformerNotationHighlight(),
        transformerNotationDiff(),
        transformerRemoveLineBreak(),
        transformerRenderWhitespace(),
      ],
    })

    const foldLast = await codeToHtml(code, {
      lang: 'ts',
      theme: 'github-dark',
      transformers: [
        transformerNotationHighlight(),
        transformerNotationDiff(),
        transformerRemoveLineBreak(),
        transformerRenderWhitespace(),
        transformerNotationFold(),
      ],
    })

    expect(foldFirst).toBe(foldLast)
    expect(foldFirst).toContain('has-fold')
    expect(foldFirst).toContain('has-highlighted')
    expect(foldFirst).toContain('has-diff')
    expect(foldFirst).toContain('<details class="fold" open><summary class="fold-summary">Body</summary>')
    expect(foldFirst).toContain('line highlighted diff add')
    expect(foldFirst).toContain('<span class="space"> </span>')
    // No space spans injected inside <summary>
    expect(foldFirst).not.toContain('<summary class="fold-summary"><span')
    // No raw newline between lines when transformerRemoveLineBreak is active
    expect(foldFirst).not.toContain('</span>\n<span')

    // Stacked notations on the same inline comment line (both orders)
    const stackedCode = [
      'const a = 1 // [!code highlight] [!code fold:start] Stacked',
      'const b = 2',
      '// [!code fold:end]',
    ].join('\n')
    const stackedA = getCodeInfo(await codeToHast(stackedCode, {
      lang: 'ts',
      theme: 'github-dark',
      transformers: [
        transformerNotationFold(),
        transformerNotationHighlight(),
      ],
    }))
    const stackedB = getCodeInfo(await codeToHast(stackedCode, {
      lang: 'ts',
      theme: 'github-dark',
      transformers: [
        transformerNotationHighlight(),
        transformerNotationFold(),
      ],
    }))
    expect(stackedA.tree).toEqual(stackedB.tree)
    expect(stackedA.tree).toEqual([
      {
        type: 'details',
        classes: ['fold'],
        open: true,
        summaryClasses: ['fold-summary'],
        label: 'Stacked',
        children: [
          {
            type: 'line',
            classes: ['line', 'highlighted'],
            text: 'const a = 1',
          },
          { type: 'newline' },
          {
            type: 'line',
            classes: ['line'],
            text: 'const b = 2',
          },
        ],
      },
    ])

    // Render whitespace with multi-word summary label (spaces in label must not be split)
    const wsLabelHtml = await codeToHtml([
      '// [!code fold:start] My Label',
      '  const x = 1',
      '// [!code fold:end]',
    ].join('\n'), {
      lang: 'ts',
      theme: 'github-dark',
      transformers: [
        transformerNotationFold(),
        transformerRenderWhitespace(),
      ],
    })
    expect(wsLabelHtml).toContain('<summary class="fold-summary">My Label</summary>')
    expect(wsLabelHtml).toContain('<span class="space"> </span>')

    // Indent guides (notation transformer before render-indent-guides)
    const guidesHtml = await codeToHtml([
      'function fn() {',
      '  // [!code fold:start] Inner',
      '  const x = 1',
      '  // [!code fold:end]',
      '}',
    ].join('\n'), {
      lang: 'ts',
      theme: 'github-dark',
      transformers: [
        transformerNotationFold(),
        transformerRenderIndentGuides(),
      ],
    })
    expect(guidesHtml).toContain('class="indent"')
    expect(guidesHtml).toContain('<details class="fold" open><summary class="fold-summary">Inner</summary>')
    expect(guidesHtml).not.toContain('fold:start')

    // Line numbers with inline fold markers
    const lineNumHtml = await codeToHtml([
      'function fn() { // [!code fold:start] fn',
      '  const x = 1',
      '} // [!code fold:end]',
    ].join('\n'), {
      lang: 'ts',
      theme: 'github-dark',
      transformers: [
        transformerNotationFold(),
        transformerRenderLineNumber(),
      ],
    })
    expect(lineNumHtml).toContain('class="line-number"')
    expect(lineNumHtml).toContain('<details class="fold" open><summary class="fold-summary">fn</summary>')

    // Escaped notation with transformerRemoveNotationEscape
    const escapedHtml = await codeToHtml([
      '// [\\!code fold:start] Escaped',
      'const a = 1',
      '// [\\!code fold:end]',
    ].join('\n'), {
      lang: 'ts',
      theme: 'github-dark',
      transformers: [
        transformerNotationFold(),
        transformerRemoveNotationEscape(),
      ],
    })
    expect(escapedHtml).not.toContain('<details')
    expect(escapedHtml).toContain('[!code fold:start] Escaped')

    // Fold whose only inner line is removed by a subsequent notation transformer
    const emptiedByOther = getCodeInfo(await codeToHast([
      'const before = 1',
      '// [!code fold:start] Emptied',
      '// [!code highlight]',
      '// [!code fold:end]',
      'const after = 2',
    ].join('\n'), {
      lang: 'ts',
      theme: 'github-dark',
      transformers: [
        transformerNotationFold(),
        transformerNotationHighlight(),
      ],
    }))
    expect(emptiedByOther.preClasses).not.toContain('has-fold')
    expect(emptiedByOther.tree.filter(n => n.type === 'details')).toHaveLength(0)
  })

  it('handles inline JSX, inline multi-token comments, unclosed #region, and partial cross-overlapping folds', async () => {
    // Inline JSX fold comment
    const inlineJsx = getCodeInfo(await codeToHast([
      '<div>',
      '  hello {/* [!code fold:start] InlineJSX */}',
      '  world {/* [!code fold:end] */}',
      '</div>',
    ].join('\n'), {
      lang: 'jsx',
      theme: 'vitesse-dark',
      transformers: [
        transformerNotationFold(),
      ],
    }))
    expect(inlineJsx.tree).toEqual([
      {
        type: 'line',
        classes: ['line'],
        text: '<div>',
      },
      {
        type: 'details',
        classes: ['fold'],
        open: true,
        summaryClasses: ['fold-summary'],
        label: 'InlineJSX',
        children: [
          {
            type: 'line',
            classes: ['line'],
            text: '  hello ',
          },
          { type: 'newline' },
          {
            type: 'line',
            classes: ['line'],
            text: '  world ',
          },
        ],
      },
      {
        type: 'line',
        classes: ['line'],
        text: '</div>',
      },
    ])

    // Inline multi-token comments (rose-pine) both emptied and with remaining notation
    using highlighter = await createHighlighter({
      themes: ['rose-pine'],
      langs: ['javascript', 'python'],
    })

    const inlineRosePine = getCodeInfo(highlighter.codeToHast([
      'const a = 1 // [!code highlight] [!code fold:start] Rose',
      'const b = 2 // [!code fold:end]',
    ].join('\n'), {
      lang: 'javascript',
      theme: 'rose-pine',
      transformers: [
        transformerNotationFold(),
        transformerNotationHighlight(),
      ],
    }))
    expect(inlineRosePine.tree).toEqual([
      {
        type: 'details',
        classes: ['fold'],
        open: true,
        summaryClasses: ['fold-summary'],
        label: 'Rose',
        children: [
          {
            type: 'line',
            classes: ['line', 'highlighted'],
            text: 'const a = 1',
          },
          { type: 'newline' },
          {
            type: 'line',
            classes: ['line'],
            text: 'const b = 2',
          },
        ],
      },
    ])

    // Multi-token #region in Python with rose-pine + unclosed #region clamping to EOF
    const unclosedRegion = getCodeInfo(highlighter.codeToHast([
      '#region Tail',
      'x = 1',
      'y = 2',
    ].join('\n'), {
      lang: 'python',
      theme: 'rose-pine',
      transformers: [
        transformerNotationFold(),
      ],
    }))
    expect(unclosedRegion.tree).toEqual([
      {
        type: 'details',
        classes: ['fold'],
        open: true,
        summaryClasses: ['fold-summary'],
        label: 'Tail',
        children: [
          {
            type: 'line',
            classes: ['line'],
            text: 'x = 1',
          },
          { type: 'newline' },
          {
            type: 'line',
            classes: ['line'],
            text: 'y = 2',
          },
        ],
      },
    ])

    // Partial cross-overlapping folds clamp inner fold to parent boundary without losing lines
    const crossOverlap = getCodeInfo(await codeToHast([
      '// [!code fold:start] Outer',
      'const a = 1',
      '// [!code fold:5] Inner',
      'const b = 2',
      '// [!code fold:end]',
      'const c = 3',
    ].join('\n'), {
      lang: 'ts',
      theme: 'github-dark',
      transformers: [
        transformerNotationFold(),
      ],
    }))
    expect(crossOverlap.tree).toEqual([
      {
        type: 'details',
        classes: ['fold'],
        open: true,
        summaryClasses: ['fold-summary'],
        label: 'Outer',
        children: [
          {
            type: 'line',
            classes: ['line'],
            text: 'const a = 1',
          },
          {
            type: 'details',
            classes: ['fold'],
            open: true,
            summaryClasses: ['fold-summary'],
            label: 'Inner',
            children: [
              {
                type: 'line',
                classes: ['line'],
                text: 'const b = 2',
              },
            ],
          },
        ],
      },
      {
        type: 'line',
        classes: ['line'],
        text: 'const c = 3',
      },
    ])
  })
})
