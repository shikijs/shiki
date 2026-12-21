import { createJavaScriptRegexEngine } from '@shikijs/engine-javascript'
import { describe, expect, it } from 'vitest'
import { codeToTokensBase, codeToTokensWithThemes, createShikiPrimitiveAsync, getLastGrammarState } from '../src'

describe('multi-theme tokenization edge cases', async () => {
  const primitive = await createShikiPrimitiveAsync({
    themes: [
      import('@shikijs/themes/github-dark'),
      import('@shikijs/themes/github-light'),
    ],
    langs: [
      import('@shikijs/langs/typescript'),
      import('@shikijs/langs/javascript'),
    ],
    engine: createJavaScriptRegexEngine(),
  })

  it('applies colorReplacements in single-scan multi-theme mode', () => {
    const tokens = codeToTokensWithThemes(primitive, 'const x = 1\n\nconst y = 2', {
      lang: 'typescript',
      themes: {
        light: 'github-light',
        dark: 'github-dark',
      },
      colorReplacements: {
        '#d73a49': '#111111',
        '#f97583': '#222222',
      },
      tokenizeTimeLimit: 0,
    })
    expect(tokens[0][0].variants.light.color).toBe('#111111')
    expect(tokens[0][0].variants.dark.color).toBe('#222222')
    expect(tokens[1]).toEqual([])
  })

  it('handles tokenizeMaxLineLength skipped lines in multi-theme mode', () => {
    const longLine = `const x = "${'a'.repeat(40)}"`
    const tokens = codeToTokensWithThemes(primitive, `const a = 1\n${longLine}`, {
      lang: 'typescript',
      themes: {
        light: 'github-light',
        dark: 'github-dark',
      },
      tokenizeMaxLineLength: 20,
      tokenizeTimeLimit: 0,
    })
    expect(tokens[1]).toEqual([
      {
        content: longLine,
        offset: 12,
        variants: {
          light: { color: '', fontStyle: 0 },
          dark: { color: '', fontStyle: 0 },
        },
      },
    ])
  })

  it('falls back cleanly on long grammarContextCode and invalid grammarState', () => {
    const longCtx = `// ${'x'.repeat(600)}`
    const tokens = codeToTokensWithThemes(primitive, 'const a = 1', {
      lang: 'typescript',
      themes: {
        light: 'github-light',
        dark: 'github-dark',
      },
      grammarContextCode: longCtx,
      tokenizeTimeLimit: 0,
    })
    expect(tokens[0].length).toBeGreaterThan(0)

    const jsTokens = codeToTokensBase(primitive, 'const a = 1', { lang: 'javascript', theme: 'github-dark', tokenizeTimeLimit: 0 })
    const jsState = getLastGrammarState(primitive, jsTokens)
    expect(() => codeToTokensWithThemes(primitive, 'const b = 2', {
      lang: 'typescript',
      themes: {
        light: 'github-light',
        dark: 'github-dark',
      },
      grammarState: jsState,
    })).toThrow()
  })
})
