import { createHighlighter } from 'shiki'
import { describe, expect, it, vi } from 'vitest'
import { shikiToMonaco } from '../src/index'

function createMockMonaco(languages: Array<{ id: string, aliases?: string[] }>) {
  const create = vi.fn()
  const createModel = vi.fn()
  const setModelLanguage = vi.fn()
  const tokenize = vi.fn()
  const colorize = vi.fn()
  const register = vi.fn()
  const setTokensProvider = vi.fn()

  const monaco = {
    editor: {
      defineTheme: vi.fn(),
      setTheme: vi.fn(),
      create,
      createModel,
      setModelLanguage,
      tokenize,
      colorize,
    },
    languages: {
      register,
      getLanguages: () => languages,
      setTokensProvider,
    },
  } as any

  return {
    monaco,
    spies: {
      create,
      createModel,
      setModelLanguage,
      tokenize,
      colorize,
      register,
      setTokensProvider,
    },
  }
}

describe('shikiToMonaco language id and alias resolution', () => {
  it('resolves language id and aliases when Monaco registers a Shiki alias', async () => {
    using highlighter = await createHighlighter({
      themes: ['vitesse-dark'],
      langs: ['shellscript'],
    })

    const { monaco, spies } = createMockMonaco([
      {
        id: 'shell',
        aliases: ['Shell', 'sh'],
      },
    ])

    shikiToMonaco(highlighter, monaco)

    expect(spies.register).not.toHaveBeenCalled()
    expect(spies.setTokensProvider).toHaveBeenCalledTimes(1)
    expect(spies.setTokensProvider.mock.calls[0][0]).toBe('shell')

    const el = {} as HTMLElement
    for (const lang of [
      'shellscript',
      'bash',
      'sh',
      'zsh',
      'shell',
    ]) {
      const options = { value: 'echo "hello"', language: lang, theme: 'vitesse-dark' }
      monaco.editor.create(el, options)
      expect(options.language).toBe(lang)
      expect(spies.create).toHaveBeenLastCalledWith(
        el,
        expect.objectContaining({ language: 'shell' }),
        undefined,
      )
    }

    const tokensProvider = spies.setTokensProvider.mock.calls[0][1]
    const result = tokensProvider.tokenize('echo "hello"', tokensProvider.getInitialState())
    expect(result.tokens.some((t: any) => t.scopes !== '')).toBe(true)
  })

  it('resolves aliases when Monaco registers the canonical Shiki language id', async () => {
    using highlighter = await createHighlighter({
      themes: ['vitesse-dark'],
      langs: ['shellscript'],
    })

    const { monaco, spies } = createMockMonaco([
      { id: 'shellscript' },
    ])

    shikiToMonaco(highlighter, monaco)

    const el = {} as HTMLElement
    for (const lang of [
      'bash',
      'sh',
      'shell',
      'zsh',
      'shellscript',
    ]) {
      monaco.editor.create(el, { value: 'echo "hello"', language: lang })
      expect(spies.create).toHaveBeenLastCalledWith(
        el,
        expect.objectContaining({ language: 'shellscript' }),
        undefined,
      )
    }
  })

  it('resolves aliases in createModel, setModelLanguage, tokenize, and colorize', async () => {
    using highlighter = await createHighlighter({
      themes: ['vitesse-dark'],
      langs: ['shellscript', 'javascript'],
    })

    const { monaco, spies } = createMockMonaco([
      { id: 'shell' },
      { id: 'javascript' },
    ])

    shikiToMonaco(highlighter, monaco)

    const uri = { path: '/test.sh' }
    monaco.editor.createModel('echo "hello"', 'bash', uri)
    expect(spies.createModel).toHaveBeenLastCalledWith('echo "hello"', 'shell', uri)

    monaco.editor.createModel('plain')
    expect(spies.createModel).toHaveBeenLastCalledWith('plain', undefined, undefined)

    const model = {}
    monaco.editor.setModelLanguage(model, 'shellscript')
    expect(spies.setModelLanguage).toHaveBeenLastCalledWith(model, 'shell')

    monaco.editor.tokenize('const a = 1', 'js')
    expect(spies.tokenize).toHaveBeenLastCalledWith('const a = 1', 'javascript')

    monaco.editor.colorize('echo 1', 'zsh', {})
    expect(spies.colorize).toHaveBeenLastCalledWith('echo 1', 'shell', {})
  })

  it('resolves custom langAlias and ignores aliases pointing to unloaded languages', async () => {
    using highlighter = await createHighlighter({
      themes: ['vitesse-dark'],
      langs: ['javascript'],
      langAlias: {
        myjs: 'javascript',
        unloaded: 'python',
      },
    })

    const { monaco, spies } = createMockMonaco([
      { id: 'javascript' },
    ])

    shikiToMonaco(highlighter, monaco)

    const el = {} as HTMLElement
    monaco.editor.create(el, { value: 'const a = 1', language: 'myjs' })
    expect(spies.create).toHaveBeenLastCalledWith(
      el,
      expect.objectContaining({ language: 'javascript' }),
      undefined,
    )

    monaco.editor.create(el, { value: 'print(1)', language: 'unloaded' })
    expect(spies.create).toHaveBeenLastCalledWith(
      el,
      expect.objectContaining({ language: 'unloaded' }),
      undefined,
    )

    monaco.editor.create(el, { value: 'const a = 1', language: 'text/javascript' })
    expect(spies.create).toHaveBeenLastCalledWith(
      el,
      expect.objectContaining({ language: 'text/javascript' }),
      undefined,
    )
  })

  it('keeps registered Monaco language ids intact and prefers canonical id for aliases', async () => {
    using highlighter = await createHighlighter({
      themes: ['vitesse-dark'],
      langs: ['shellscript'],
    })

    const { monaco, spies } = createMockMonaco([
      { id: 'shell' },
      { id: 'shellscript' },
    ])

    shikiToMonaco(highlighter, monaco)

    expect(spies.setTokensProvider.mock.calls.map((c: any[]) => c[0])).toEqual(['shellscript', 'shell'])

    const el = {} as HTMLElement
    monaco.editor.create(el, { language: 'shell' })
    expect(spies.create).toHaveBeenLastCalledWith(
      el,
      expect.objectContaining({ language: 'shell' }),
      undefined,
    )

    monaco.editor.create(el, { language: 'shellscript' })
    expect(spies.create).toHaveBeenLastCalledWith(
      el,
      expect.objectContaining({ language: 'shellscript' }),
      undefined,
    )

    monaco.editor.create(el, { language: 'bash' })
    expect(spies.create).toHaveBeenLastCalledWith(
      el,
      expect.objectContaining({ language: 'shellscript' }),
      undefined,
    )
  })

  it('does not double-wrap editor methods or mutate frozen options on repeated calls', async () => {
    using highlighter = await createHighlighter({
      themes: ['vitesse-dark'],
      langs: ['shellscript'],
    })

    const languages = [
      { id: 'shell' },
    ]
    const { monaco, spies } = createMockMonaco(languages)

    shikiToMonaco(highlighter, monaco)

    const { create, createModel, setModelLanguage, tokenize, colorize } = monaco.editor

    languages.push({ id: 'bash' }, { id: 'javascript' })
    await highlighter.loadLanguage('javascript')
    shikiToMonaco(highlighter, monaco)

    expect(monaco.editor.create).toBe(create)
    expect(monaco.editor.createModel).toBe(createModel)
    expect(monaco.editor.setModelLanguage).toBe(setModelLanguage)
    expect(monaco.editor.tokenize).toBe(tokenize)
    expect(monaco.editor.colorize).toBe(colorize)

    const el = {} as HTMLElement
    const frozenOptions = Object.freeze({ value: 'echo "hello"', language: 'zsh' })
    monaco.editor.create(el, frozenOptions)
    expect(frozenOptions.language).toBe('zsh')
    expect(spies.create).toHaveBeenLastCalledWith(
      el,
      expect.objectContaining({ language: 'bash' }),
      undefined,
    )

    monaco.editor.create(el, { language: 'bash' })
    expect(spies.create).toHaveBeenLastCalledWith(
      el,
      expect.objectContaining({ language: 'bash' }),
      undefined,
    )

    monaco.editor.create(el, { language: 'shell' })
    expect(spies.create).toHaveBeenLastCalledWith(
      el,
      expect.objectContaining({ language: 'shell' }),
      undefined,
    )

    monaco.editor.tokenize('const a = 1', 'js')
    expect(spies.tokenize).toHaveBeenLastCalledWith('const a = 1', 'javascript')
  })
})
