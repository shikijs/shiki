import type { Element, ElementContent, Root } from 'hast'
import { codeToHast } from 'shiki'
import { describe, expect, it } from 'vitest'
import { transformerRemoveComments } from '../src'

function extractText(node: ElementContent): string {
  if (node.type === 'text')
    return node.value
  if (node.type === 'element')
    return node.children.map(extractText).join('')
  return ''
}

function hastToLines(root: Root): string[] {
  const pre = root.children[0] as Element
  const code = pre.children[0] as Element
  return code.children
    .filter((child): child is Element => child.type === 'element')
    .map(line => extractText(line))
}

describe('transformerRemoveComments', () => {
  it('filters comments using a predicate function', async () => {
    const code = [
      '// prettier-ignore',
      'const x = 1 // keep inline',
      '/* prettier-ignore */',
      '// keep standalone',
      'const y = 2',
    ].join('\n')

    const hast = await codeToHast(code, {
      lang: 'js',
      theme: 'github-dark',
      includeExplanation: 'scopeName',
      transformers: [
        transformerRemoveComments({
          filter: comment => comment.includes('prettier-ignore'),
        }),
      ],
    })

    expect(hastToLines(hast)).toEqual([
      'const x = 1 // keep inline',
      '// keep standalone',
      'const y = 2',
    ])
  })

  it('filters comments using a RegExp including stateful global flag', async () => {
    const code = [
      '// prettier-ignore',
      'const a = 1',
      '// prettier-ignore',
      'const b = 2',
      '// normal comment',
      'const c = 3',
    ].join('\n')

    const hast = await codeToHast(code, {
      lang: 'js',
      theme: 'github-dark',
      includeExplanation: 'scopeName',
      transformers: [
        transformerRemoveComments({
          filter: /prettier-ignore/g,
        }),
      ],
    })

    expect(hastToLines(hast)).toEqual([
      'const a = 1',
      'const b = 2',
      '// normal comment',
      'const c = 3',
    ])
  })

  it('groups multi-token comments so themes splitting comment delimiters do not leave fragments', async () => {
    const code = [
      '// prettier-ignore',
      'const a = 1 // keep me',
      '/* prettier-ignore */',
      'const b = /* keep */ /* prettier-ignore */ 2',
    ].join('\n')

    const seen: Array<{ comment: string, tokenCount: number }> = []

    const hast = await codeToHast(code, {
      lang: 'js',
      theme: 'rose-pine',
      includeExplanation: 'scopeName',
      transformers: [
        transformerRemoveComments({
          filter: (comment, commentTokens) => {
            seen.push({ comment, tokenCount: commentTokens.length })
            return comment.includes('prettier-ignore')
          },
        }),
      ],
    })

    expect(hastToLines(hast)).toEqual([
      'const a = 1 // keep me',
      'const b = /* keep */ 2',
    ])
    expect(seen).toEqual([
      { comment: '// prettier-ignore', tokenCount: 2 },
      { comment: '// keep me', tokenCount: 2 },
      { comment: '/* prettier-ignore */', tokenCount: 3 },
      { comment: '/* keep */', tokenCount: 3 },
      { comment: '/* prettier-ignore */', tokenCount: 3 },
    ])
  })

  it('handles multi-token JSDoc comments as a single comment run', async () => {
    const code = [
      '/** @param {string} x */',
      'function fn(x) { return x }',
    ].join('\n')

    const hast = await codeToHast(code, {
      lang: 'ts',
      theme: 'github-dark',
      includeExplanation: 'scopeName',
      transformers: [
        transformerRemoveComments({
          filter: comment => comment.includes('@param'),
        }),
      ],
    })

    expect(hastToLines(hast)).toEqual([
      'function fn(x) { return x }',
    ])
  })

  it('respects removeEmptyLines: false when filtering', async () => {
    const code = [
      '// prettier-ignore',
      'const a = 1',
      '',
      '// keep',
      'const b = 2',
    ].join('\n')

    const hast = await codeToHast(code, {
      lang: 'js',
      theme: 'github-dark',
      includeExplanation: 'scopeName',
      transformers: [
        transformerRemoveComments({
          removeEmptyLines: false,
          filter: /prettier-ignore/,
        }),
      ],
    })

    expect(hastToLines(hast)).toEqual([
      '',
      'const a = 1',
      '',
      '// keep',
      'const b = 2',
    ])
  })

  it('preserves unrelated blank lines when removeEmptyLines is true', async () => {
    const code = [
      '// keep',
      '',
      '// prettier-ignore',
      'const a = 1',
    ].join('\n')

    const hast = await codeToHast(code, {
      lang: 'js',
      theme: 'github-dark',
      includeExplanation: 'scopeName',
      transformers: [
        transformerRemoveComments({
          filter: /prettier-ignore/,
        }),
      ],
    })

    expect(hastToLines(hast)).toEqual([
      '// keep',
      '',
      'const a = 1',
    ])
  })

  it('strips leading merged whitespace before passing comment text to filter and separates adjacent block comments', async () => {
    const code = [
      '  // prettier-ignore',
      '  const a = 1 // keep',
      '  const b = /* keep */ /* prettier-ignore */ 2',
    ].join('\n')

    for (const theme of ['github-dark', 'rose-pine']) {
      const hast = await codeToHast(code, {
        lang: 'js',
        theme,
        includeExplanation: 'scopeName',
        transformers: [
          transformerRemoveComments({
            filter: /^(?:\/\/|\/\*)\s*prettier-ignore/,
          }),
        ],
      })

      expect(hastToLines(hast)).toEqual([
        '  const a = 1 // keep',
        '  const b = /* keep */ 2',
      ])
    }
  })
})
