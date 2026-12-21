import { createJavaScriptRegexEngine } from '@shikijs/engine-javascript'
import { createHighlighter } from 'shiki'
import { expect, it } from 'vitest'

it('langAlias', async () => {
  using highlighter = await createHighlighter({
    langs: ['javascript'],
    langAlias: {
      mylang: 'javascript',
    },
    themes: ['nord'],
    engine: createJavaScriptRegexEngine(),
  })

  await highlighter.loadLanguage('mylang' as any)
})

it('setLangAlias', async () => {
  const initialAlias = { existing: 'javascript' }
  using highlighter = await createHighlighter({
    langs: [],
    langAlias: initialAlias,
    themes: ['nord'],
    engine: createJavaScriptRegexEngine(),
  })

  highlighter.setLangAlias('myts', 'typescript')
  expect(highlighter.resolveLangAlias('myts')).toBe('typescript')
  expect(highlighter.getLoadedLanguages()).toContain('myts')
  // Does not mutate caller's initial langAlias object
  expect('myts' in initialAlias).toBe(false)

  await highlighter.loadLanguage('myts' as any)
  const htmlFromAlias = highlighter.codeToHtml('const x: number = 1', {
    lang: 'myts' as any,
    theme: 'nord',
  })
  const htmlFromCanonical = highlighter.codeToHtml('const x: number = 1', {
    lang: 'typescript',
    theme: 'nord',
  })
  expect(htmlFromAlias).toBe(htmlFromCanonical)

  // Chained alias
  highlighter.setLangAlias('myts2', 'myts')
  expect(highlighter.resolveLangAlias('myts2')).toBe('typescript')

  // Update existing alias
  highlighter.setLangAlias('myts2', 'javascript')
  expect(highlighter.resolveLangAlias('myts2')).toBe('javascript')

  // Remove alias with null
  highlighter.setLangAlias('myts2', null)
  expect(highlighter.resolveLangAlias('myts2')).toBe('myts2')
  expect(highlighter.getLoadedLanguages()).not.toContain('myts2')

  highlighter.setLangAlias('myts', null)
  expect(highlighter.resolveLangAlias('myts')).toBe('myts')
  expect(highlighter.getLoadedLanguages()).not.toContain('myts')
  expect(() => highlighter.getLanguage('myts')).toThrow(/not found/)

  // Built-in grammar aliases stay separate from user aliases
  expect(highlighter.resolveLangAlias('ts')).toBe('ts')
  highlighter.setLangAlias('myshortts', 'ts')
  expect(highlighter.getLanguage('myshortts').name).toBe('typescript')
  highlighter.setLangAlias('ts', 'javascript')
  expect(highlighter.resolveLangAlias('ts')).toBe('javascript')
  highlighter.setLangAlias('ts', null)
  expect(highlighter.resolveLangAlias('ts')).toBe('ts')
  expect(highlighter.getLanguage('ts').name).toBe('typescript')
})
