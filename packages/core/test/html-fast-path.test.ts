import type { CodeToHastOptions } from '@shikijs/types'
import { createJavaScriptRegexEngine } from '@shikijs/engine-javascript'
import { describe, expect, it } from 'vitest'
import { createHighlighterCore, hastToHtml } from '../src'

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

  it('matches hastToHtml(codeToHast) byte-for-byte for multiple themes', () => {
    for (const defaultColor of ['light', 'dark', false, 'light-dark()'] as const) {
      const opts = {
        lang: 'typescript',
        themes: { light: 'github-light', dark: 'github-dark' },
        defaultColor,
      }
      const html = shiki.codeToHtml(trickyCode, opts)
      const expected = hastToHtml(shiki.codeToHast(trickyCode, opts))
      expect(html).toBe(expected)
    }
  })

  it('matches hastToHtml(codeToHast) byte-for-byte with transformers and decorations', () => {
    const opts: CodeToHastOptions = {
      lang: 'typescript',
      theme: 'vitesse-dark',
      decorations: [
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
          },
          pre(node) {
            this.addClassToHast(node, 'custom-pre')
          },
        },
      ],
    }
    const html = shiki.codeToHtml(trickyCode, opts)
    const expected = hastToHtml(shiki.codeToHast(trickyCode, opts))
    expect(html).toBe(expected)
  })
})
