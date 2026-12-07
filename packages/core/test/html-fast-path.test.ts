import type { CodeToHastOptions } from '@shikijs/types'
import { createJavaScriptRegexEngine } from '@shikijs/engine-javascript'
import { FontStyle } from '@shikijs/vscode-textmate'
import { describe, expect, it } from 'vitest'
import { createHighlighterCore, getTokenStyleObject, hastToHtml, splitToken, splitTokens, stringifyTokenStyle } from '../src'
import { getTokenStyleString, isWhitespaceOnly, mergeAdjacentStyledTokens, mergeWhitespaceTokens, splitWhitespaceTokens } from '../src/highlight/_internal'

describe('codeToHtml direct fast path parity with hastToHtml(codeToHast)', async () => {
  const shiki = await createHighlighterCore({
    themes: [
      import('@shikijs/themes/github-dark'),
      import('@shikijs/themes/github-light'),
      import('@shikijs/themes/vitesse-dark'),
    ],
    langs: [
      import('@shikijs/langs/typescript'),
      import('@shikijs/langs/html'),
      import('@shikijs/langs/css'),
    ],
    engine: createJavaScriptRegexEngine(),
  })

  const trickyCode = [
    `const s = "<div title=\\"a & b 'c' \`d\`\\">\u0000\u00A0&amp;</div>"`,
    `const fn = <T extends Record<string, unknown>>(x: T): boolean => x !== null && x !== undefined`,
    `// comment with <script> & "quotes" 'single' \`backtick\``,
    ``,
    `  \t  const spaced = 1 + 2`,
  ].join('\n')

  it('matches hastToHtml(codeToHast) byte-for-byte for single theme', () => {
    for (const structure of ['classic', 'inline'] as const) {
      for (const tabindex of ['0', false, 2, undefined] as const) {
        for (const rootStyle of [undefined, false, 'background:red;color:"blue" & \'x\''] as const) {
          for (const mergeWhitespaces of [true, false, 'never'] as const) {
            const opts = {
              lang: 'typescript',
              theme: 'github-dark',
              structure,
              tabindex,
              rootStyle,
              mergeWhitespaces,
              tokenizeTimeLimit: 0,
            }
            const html = shiki.codeToHtml(trickyCode, opts)
            const expected = hastToHtml(shiki.codeToHast(trickyCode, opts))
            expect(html).toBe(expected)
          }
        }
      }
    }
  })

  it('matches hastToHtml(codeToHast) for mergeSameStyleTokens and private/public meta', () => {
    const mergedOpts: CodeToHastOptions = {
      lang: 'typescript',
      theme: 'github-dark',
      mergeSameStyleTokens: true,
      meta: { _private: 'ignored' },
      tokenizeTimeLimit: 0,
    }
    expect(shiki.codeToHtml(trickyCode, mergedOpts))
      .toBe(hastToHtml(shiki.codeToHast(trickyCode, mergedOpts)))

    const publicMetaOpts: CodeToHastOptions = {
      lang: 'typescript',
      theme: 'github-dark',
      meta: { 'data-lang': 'ts', 'title': 'a\0"b&c\'d`e' },
      tokenizeTimeLimit: 0,
    }
    expect(shiki.codeToHtml(trickyCode, publicMetaOpts))
      .toBe(hastToHtml(shiki.codeToHast(trickyCode, publicMetaOpts)))
  })

  it('matches hastToHtml(codeToHast) byte-for-byte for multiple themes', () => {
    for (const defaultColor of ['light', 'dark', false, 'light-dark()'] as const) {
      const opts = {
        lang: 'typescript',
        themes: { light: 'github-light', dark: 'github-dark' },
        defaultColor,
        tokenizeTimeLimit: 0,
      }
      const html = shiki.codeToHtml(trickyCode, opts)
      const expected = hastToHtml(shiki.codeToHast(trickyCode, opts))
      expect(html).toBe(expected)
    }
  })

  it('matches hastToHtml(codeToHast) with transformers, decorations, and fallback HAST shapes', () => {
    const opts: CodeToHastOptions = {
      lang: 'typescript',
      theme: 'vitesse-dark',
      tokenizeTimeLimit: 0,
      decorations: [
        {
          start: { line: 0, character: 0 },
          end: { line: 0, character: 20 },
          properties: {
            class: ['outer'],
          },
        },
        {
          start: { line: 0, character: 6 },
          end: { line: 0, character: 15 },
          properties: {
            'class': ['hl', 'active'],
            'data-id': 'x"y&z',
          },
        },
      ],
      transformers: [
        {
          line(node, line) {
            node.properties['data-line'] = line
            node.properties['data-nan'] = Number.NaN
            node.properties['data-skip'] = false
          },
          pre(node) {
            this.addClassToHast(node, 'custom-pre')
          },
          postprocess(html) {
            return `${html}<!--post-->`
          },
        },
      ],
    }
    const html = shiki.codeToHtml(trickyCode, opts)
    const expected = `${hastToHtml(shiki.codeToHast(trickyCode, opts))}<!--post-->`
    expect(html).toBe(expected)

    // Fallback cases for tryFastHastToHtml (non-standard tags, comments, br with props/children, non-standard attrs)
    const fallbackCases: CodeToHastOptions['transformers'][] = [
      [
        {
          root(node) { node.children.push({ type: 'comment', value: 'c' }) },
        },
      ],
      [
        {
          pre(node) {
            node.children.push({
              type: 'element',
              tagName: 'br',
              properties: { class: 'x' },
              children: [],
            })
          },
        },
      ],
      [
        {
          pre(node) {
            node.children.push({
              type: 'element',
              tagName: 'br',
              properties: {},
              children: [
                { type: 'text', value: 'x' },
              ],
            })
          },
        },
      ],
      [
        {
          pre(node) {
            node.children.push({
              type: 'element',
              tagName: 'custom-widget',
              properties: {},
              children: [],
            })
          },
        },
      ],
      [
        {
          pre(node) { node.properties['data-BAD'] = '1' },
        },
      ],
      [
        {
          pre(node) { node.properties.onclick = 'alert(1)' },
        },
      ],
      [
        {
          pre(node) { node.properties['data-arr'] = ['a', 'b'] },
        },
      ],
      [
        {
          pre(node) {
            node.properties.class = [
              { bad: true } as any,
            ]
          },
        },
      ],
      [
        {
          pre(node) { node.properties['data-bool'] = true },
        },
      ],
    ]
    for (const transformers of fallbackCases) {
      const fOpts: CodeToHastOptions = {
        lang: 'typescript',
        theme: 'github-dark',
        transformers,
        tokenizeTimeLimit: 0,
      }
      expect(shiki.codeToHtml('const x = 1', fOpts))
        .toBe(hastToHtml(shiki.codeToHast('const x = 1', fOpts)))
    }
  })
})

describe('internal style, whitespace, and token utilities', () => {
  it('handles all fontStyle and bgColor combinations', () => {
    const cases = [
      { color: '#fff', bgColor: '#000', fontStyle: FontStyle.Italic | FontStyle.Bold | FontStyle.Underline | FontStyle.Strikethrough },
      { bgColor: '#111' },
      { fontStyle: FontStyle.Italic },
      { fontStyle: FontStyle.Bold },
      { fontStyle: FontStyle.Underline },
      { fontStyle: FontStyle.Strikethrough },
      { fontStyle: FontStyle.Underline | FontStyle.Strikethrough },
      { color: '#aaa', fontStyle: FontStyle.Underline },
      { color: '#aaa', fontStyle: FontStyle.Strikethrough },
      { color: '#aaa', fontStyle: FontStyle.Underline | FontStyle.Strikethrough },
    ]
    for (const tok of cases) {
      const obj = getTokenStyleObject(tok)
      expect(getTokenStyleString({ content: 'a', offset: 0, ...tok })).toBe(stringifyTokenStyle(obj))
    }
    expect(stringifyTokenStyle('color:red')).toBe('color:red')
  })

  it('handles ASCII and non-ASCII whitespace detection and merging', () => {
    expect(isWhitespaceOnly('')).toBe(false)
    expect(isWhitespaceOnly(' \t\r\n')).toBe(true)
    expect(isWhitespaceOnly('\u00A0\u2003\u3000\uFEFF')).toBe(true)
    expect(isWhitespaceOnly('日本語')).toBe(false)
    expect(isWhitespaceOnly('a ')).toBe(false)

    // Underlined token prevents merging preceding whitespace
    const merged = mergeWhitespaceTokens([
      [
        { content: '  ', offset: 0 },
        { content: 'x', offset: 2, fontStyle: FontStyle.Underline },
      ],
    ])
    expect(merged[0]).toHaveLength(2)

    // splitWhitespaceTokens keeps plain tokens unchanged and splits leading/trailing whitespace
    expect(splitWhitespaceTokens([
      [
        { content: 'plain', offset: 0 },
        { content: ' a ', offset: 5 },
      ],
    ])).toEqual([
      [
        { content: 'plain', offset: 0 },
        { content: ' ', offset: 5 },
        { content: 'a', offset: 6 },
        { content: ' ', offset: 7 },
      ],
    ])

    // mergeAdjacentStyledTokens merges consecutive identical styles
    expect(mergeAdjacentStyledTokens([
      [
        { content: 'a', offset: 0, color: '#fff' },
        { content: 'b', offset: 1, color: '#fff' },
        { content: 'c', offset: 2, color: '#000' },
      ],
    ])).toEqual([
      [
        { content: 'ab', offset: 0, color: '#fff' },
        { content: 'c', offset: 2, color: '#000' },
      ],
    ])
  })

  it('handles splitToken and splitTokens edge cases', () => {
    expect(splitToken({ content: 'abcd', offset: 5 }, [2])).toEqual([
      { content: 'ab', offset: 5 },
      { content: 'cd', offset: 7 },
    ])
    const lines = [
      [],
      [
        { content: 'ab', offset: 0 },
      ],
    ]
    expect(splitTokens(lines, [])).toBe(lines)
    expect(splitTokens(lines, [1])).toEqual([
      [],
      [
        { content: 'a', offset: 0 },
        { content: 'b', offset: 1 },
      ],
    ])
  })
})
