import type { GrammarState, ThemedToken } from '@shikijs/types'
import type { Root } from 'hast'
import { guessEmbeddedLanguages } from '@shikijs/core'
import { createJavaScriptRawEngine, createJavaScriptRegexEngine } from '@shikijs/engine-javascript'
import { beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest'

const MDX_YAML_AND_FENCES = `---
title: Demo
---

import { Badge } from './Badge'
export const meta = { draft: false }

# Heading

<Badge count={1 + 2} label="hi">Content</Badge>

{meta.draft ? 'draft' : 'live'}

\`\`\`ts
const answer: number = 42
\`\`\`

~~~python
def greet(name: str) -> str:
    return name
~~~
`

const MDX_TOML_AND_JSX = `+++
title = "Demo"
count = 2
+++

import { Widget } from './Widget'

<Widget active={true} />
`

describe('shorthands with embedded sub-grammars (mdx)', () => {
  beforeEach(() => {
    vi.resetModules()
  })

  it('matches createHighlighter across all 5 highlighting shorthands for mdx', async () => {
    const shiki = await import('../src')
    using ref = await shiki.createHighlighter({
      langs: [
        'mdx',
        'tsx',
        'yaml',
        'toml',
        'ts',
        'python',
      ],
      themes: ['vitesse-light', 'vitesse-dark'],
    })

    const html = await shiki.codeToHtml(MDX_YAML_AND_FENCES, {
      lang: 'mdx',
      theme: 'vitesse-light',
    })
    expect(html).toBe(ref.codeToHtml(MDX_YAML_AND_FENCES, {
      lang: 'mdx',
      theme: 'vitesse-light',
    }))

    const hast = await shiki.codeToHast(MDX_YAML_AND_FENCES, {
      lang: 'mdx',
      theme: 'vitesse-light',
    })
    expect(hast).toEqual(ref.codeToHast(MDX_YAML_AND_FENCES, {
      lang: 'mdx',
      theme: 'vitesse-light',
    }))

    const tokens = await shiki.codeToTokens(MDX_YAML_AND_FENCES, {
      lang: 'mdx',
      theme: 'vitesse-light',
    })
    const refTokens = ref.codeToTokens(MDX_YAML_AND_FENCES, {
      lang: 'mdx',
      theme: 'vitesse-light',
    })
    expect(tokens.tokens).toEqual(refTokens.tokens)

    const tokensBase = await shiki.codeToTokensBase(MDX_YAML_AND_FENCES, {
      lang: 'mdx',
      theme: 'vitesse-light',
    })
    expect(tokensBase).toEqual(ref.codeToTokensBase(MDX_YAML_AND_FENCES, {
      lang: 'mdx',
      theme: 'vitesse-light',
    }))

    const tokensWithThemes = await shiki.codeToTokensWithThemes(MDX_YAML_AND_FENCES, {
      lang: 'mdx',
      themes: {
        light: 'vitesse-light',
        dark: 'vitesse-dark',
      },
    })
    expect(tokensWithThemes).toEqual(ref.codeToTokensWithThemes(MDX_YAML_AND_FENCES, {
      lang: 'mdx',
      themes: {
        light: 'vitesse-light',
        dark: 'vitesse-dark',
      },
    }))

    const tomlHtml = await shiki.codeToHtml(MDX_TOML_AND_JSX, {
      lang: 'mdx',
      theme: 'vitesse-light',
    })
    expect(tomlHtml).toBe(ref.codeToHtml(MDX_TOML_AND_JSX, {
      lang: 'mdx',
      theme: 'vitesse-light',
    }))

    const singleton = await shiki.getSingletonHighlighter()
    expect(singleton.getLoadedLanguages()).toEqual(
      expect.arrayContaining([
        'mdx',
        'tsx',
        'yaml',
        'toml',
        'typescript',
        'python',
      ]),
    )
    singleton.dispose()
  })

  it('loads embedded grammars in getLastGrammarState shorthand for mdx and markdown', async () => {
    const shiki = await import('../src')
    using ref = await shiki.createHighlighter({
      langs: [
        'mdx',
        'markdown',
        'tsx',
        'yaml',
        'toml',
        'ts',
      ],
      themes: ['vitesse-light'],
    })

    const mdxOpenFence = 'import Foo from "./foo"\n\n<Foo a={1} />\n\n```ts\nlet value:'
    const mdxState = await shiki.getLastGrammarState(mdxOpenFence, {
      lang: 'mdx',
      theme: 'vitesse-light',
    })
    const refMdxState = ref.getLastGrammarState(mdxOpenFence, {
      lang: 'mdx',
      theme: 'vitesse-light',
    })
    expect(mdxState.getScopes()).toEqual(refMdxState.getScopes())
    expect(mdxState.getScopes()).toContain('meta.type.annotation.ts')

    const continuedTokens = await shiki.codeToTokens('Omit<{}, string>', {
      lang: 'mdx',
      theme: 'vitesse-light',
      grammarState: mdxState,
    })
    const refContinuedTokens = ref.codeToTokens('Omit<{}, string>', {
      lang: 'mdx',
      theme: 'vitesse-light',
      grammarState: refMdxState,
    })
    expect(continuedTokens.tokens).toEqual(refContinuedTokens.tokens)

    const mdxWithTomlAndExport = '+++\ntitle = "Demo"\n+++\n\nexport const a:'
    const tomlState = await shiki.getLastGrammarState(mdxWithTomlAndExport, {
      lang: 'mdx',
      theme: 'vitesse-light',
    })
    const refTomlState = ref.getLastGrammarState(mdxWithTomlAndExport, {
      lang: 'mdx',
      theme: 'vitesse-light',
    })
    expect(tomlState.getScopes()).toEqual(refTomlState.getScopes())
    expect(tomlState.getScopes()).toContain('meta.type.annotation.tsx')

    const mdOpenFence = '---\ntitle: hi\n---\n\n```ts\nlet value:'
    const mdState = await shiki.getLastGrammarState(mdOpenFence, {
      lang: 'markdown',
      theme: 'vitesse-light',
    })
    const refMdState = ref.getLastGrammarState(mdOpenFence, {
      lang: 'markdown',
      theme: 'vitesse-light',
    })
    expect(mdState.getScopes()).toEqual(refMdState.getScopes())
    expect(mdState.getScopes()).toContain('meta.type.annotation.ts')

    const singleton = await shiki.getSingletonHighlighter()
    expect(singleton.getLoadedLanguages()).toEqual(
      expect.arrayContaining([
        'mdx',
        'markdown',
        'tsx',
        'yaml',
        'toml',
        'typescript',
      ]),
    )
    singleton.dispose()
  })

  it('loads tsx automatically in createHighlighter({ langs: [\'mdx\'] })', async () => {
    const { createHighlighter } = await import('../src')
    using shiki = await createHighlighter({
      langs: ['mdx'],
      themes: ['vitesse-light'],
    })
    using ref = await createHighlighter({
      langs: ['mdx', 'tsx'],
      themes: ['vitesse-light'],
    })

    expect(shiki.getLoadedLanguages()).toEqual(expect.arrayContaining(['mdx', 'tsx']))

    const code = 'import { Button } from "./Button"\n\n<Button disabled={false}>Save</Button>'
    expect(shiki.codeToHtml(code, { lang: 'mdx', theme: 'vitesse-light' }))
      .toBe(ref.codeToHtml(code, { lang: 'mdx', theme: 'vitesse-light' }))
  })

  it('lazily loads new fenced languages and reloads mdx on subsequent shorthand calls', async () => {
    const shiki = await import('../src')
    using ref = await shiki.createHighlighter({
      langs: ['mdx', 'tsx', 'python', 'rust'],
      themes: ['vitesse-light'],
    })

    await shiki.codeToHtml('# Title\n\n<Card count={1} />', {
      lang: 'mdx',
      theme: 'vitesse-light',
    })
    const singleton = await shiki.getSingletonHighlighter()
    expect(singleton.getLoadedLanguages()).toContain('tsx')
    expect(singleton.getLoadedLanguages()).not.toContain('python')
    expect(singleton.getLoadedLanguages()).not.toContain('rust')

    const pythonMdx = '```python\ndef add(a: int, b: int) -> int:\n    return a + b\n```'
    const pythonHtml = await shiki.codeToHtml(pythonMdx, {
      lang: 'mdx',
      theme: 'vitesse-light',
    })
    expect(singleton.getLoadedLanguages()).toContain('python')
    expect(pythonHtml).toBe(ref.codeToHtml(pythonMdx, {
      lang: 'mdx',
      theme: 'vitesse-light',
    }))

    const rustMdx = '~~~rust\nfn main() {\n    let x = 1;\n}\n~~~'
    const rustHtml = await shiki.codeToHtml(rustMdx, {
      lang: 'mdx',
      theme: 'vitesse-light',
    })
    expect(singleton.getLoadedLanguages()).toContain('rust')
    expect(rustHtml).toBe(ref.codeToHtml(rustMdx, {
      lang: 'mdx',
      theme: 'vitesse-light',
    }))

    singleton.dispose()
  })

  it('handles shiki/bundle/web gracefully when toml is absent but tsx is bundled', async () => {
    const web = await import('shiki/bundle/web')
    using ref = await web.createHighlighter({
      langs: ['mdx', 'tsx', 'ts'],
      themes: ['vitesse-light'],
    })

    const code = `${MDX_TOML_AND_JSX}\n\`\`\`ts\nconst n: number = 1\n\`\`\`\n`
    const html = await web.codeToHtml(code, {
      lang: 'mdx',
      theme: 'vitesse-light',
    })

    expect(html).toBe(ref.codeToHtml(code, {
      lang: 'mdx',
      theme: 'vitesse-light',
    }))

    const singleton = await web.getSingletonHighlighter()
    expect(singleton.getLoadedLanguages()).toEqual(
      expect.arrayContaining(['mdx', 'tsx', 'typescript']),
    )
    expect(singleton.getLoadedLanguages()).not.toContain('toml')
    singleton.dispose()
  })

  it('handles user langAlias, uppercase aliases, special languages, and prototype keys safely', async () => {
    const shiki = await import('../src')
    const singleton = await shiki.getSingletonHighlighter({
      langAlias: {
        mymdx: 'mdx',
        myts: 'typescript',
      },
    })

    const aliasHtml = await shiki.codeToHtml('```myts\nconst x: number = 1\n```', {
      lang: 'mymdx' as any,
      theme: 'vitesse-light',
    })
    expect(singleton.getLoadedLanguages()).toEqual(
      expect.arrayContaining(['mdx', 'tsx', 'typescript']),
    )
    expect(aliasHtml).toContain('const')

    const protoMdx = [
      '```constructor',
      'bad',
      '```',
      '```toString',
      'bad',
      '```',
      '```valueOf',
      'bad',
      '```',
    ].join('\n')
    const protoHtml = await shiki.codeToHtml(protoMdx, {
      lang: 'mdx',
      theme: 'vitesse-light',
    })
    expect(protoHtml).toContain('constructor')

    for (const specialLang of ['text', 'plain', 'ansi'] as const) {
      const out = await shiki.codeToHtml('hello world', {
        lang: specialLang,
        theme: 'vitesse-light',
      })
      expect(out).toContain('hello world')
    }

    singleton.dispose()

    using aliasHighlighter = await shiki.createHighlighter({
      langs: [
        'md',
        'adoc',
        'jade',
        'wiki',
        'python',
        'scss',
        'ts',
      ],
      themes: ['vitesse-light'],
    })
    expect(guessEmbeddedLanguages('```ts\nconst x = 1\n```', 'md', aliasHighlighter)).toContain('ts')
    expect(guessEmbeddedLanguages('[source,python]\n----\n----', 'ADOC', aliasHighlighter)).toContain('python')
    expect(guessEmbeddedLanguages(':scss\n  a { color: red; }', 'JADE', aliasHighlighter)).toContain('scss')
    expect(guessEmbeddedLanguages('<syntaxhighlight lang="ts">const x = 1</syntaxhighlight>', 'WIKI', aliasHighlighter)).toContain('ts')
  })

  it('highlights @shikijs/langs-precompiled/mdx with JavaScript regex engines', async () => {
    const { createHighlighterCore } = await import('@shikijs/core')
    const precompiledCode = 'import { Card } from "./Card"\n\n<Card count={1 + 2} />'

    using precompiled = await createHighlighterCore({
      langs: [import('@shikijs/langs-precompiled/mdx')],
      themes: [import('@shikijs/themes/vitesse-light')],
      engine: createJavaScriptRawEngine(),
    })
    expect(precompiled.getLoadedLanguages()).toEqual(expect.arrayContaining(['mdx', 'tsx']))
    const precompiledHtml = precompiled.codeToHtml(precompiledCode, {
      lang: 'mdx',
      theme: 'vitesse-light',
    })
    expect(precompiledHtml).toContain('Card')
    expect(precompiledHtml).toContain('import')

    using jsEngine = await createHighlighterCore({
      langs: [import('@shikijs/langs/mdx')],
      themes: [import('@shikijs/themes/vitesse-light')],
      engine: createJavaScriptRegexEngine(),
    })
    expect(jsEngine.getLoadedLanguages()).toEqual(expect.arrayContaining(['mdx', 'tsx']))
    expect(jsEngine.codeToHtml(precompiledCode, {
      lang: 'mdx',
      theme: 'vitesse-light',
    })).toBe(precompiledHtml)
  })

  it('loads punctuation-containing sub-grammars in asciidoc shorthand', async () => {
    const shiki = await import('../src')
    const code = [
      '[source,c++]',
      '----',
      'int main() { return 0; }',
      '----',
      '',
      '[source,c#]',
      '----',
      'class App {}',
      '----',
      '',
      '[source,f#]',
      '----',
      'let value = 1',
      '----',
    ].join('\n')

    using ref = await shiki.createHighlighter({
      langs: [
        'asciidoc',
        'c++',
        'c#',
        'f#',
      ],
      themes: ['vitesse-light'],
    })

    const html = await shiki.codeToHtml(code, {
      lang: 'asciidoc',
      theme: 'vitesse-light',
    })
    expect(html).toBe(ref.codeToHtml(code, {
      lang: 'asciidoc',
      theme: 'vitesse-light',
    }))

    const singleton = await shiki.getSingletonHighlighter()
    expect(singleton.getLoadedLanguages()).toEqual(
      expect.arrayContaining([
        'asciidoc',
        'cpp',
        'csharp',
        'fsharp',
      ]),
    )
    singleton.dispose()
  })

  it('loads punctuation-containing sub-grammars in latex shorthand', async () => {
    const shiki = await import('../src')
    const code = [
      '\\begin{minted}{c++}',
      'int main() { return 0; }',
      '\\end{minted}',
      '',
      '\\begin{pyglist}{c#}',
      'class App {}',
      '\\end{pyglist}',
      '',
      '\\begin{lstlisting}[language={ c++ }]',
      'int x = 0;',
      '\\end{lstlisting}',
      '',
      '\\begin{lstlisting}[caption=FSharp, language=f#]',
      'let value = 1',
      '\\end{lstlisting}',
    ].join('\n')

    using ref = await shiki.createHighlighter({
      langs: [
        'latex',
        'c++',
        'c#',
        'f#',
      ],
      themes: ['vitesse-light'],
    })

    const html = await shiki.codeToHtml(code, {
      lang: 'latex',
      theme: 'vitesse-light',
    })
    expect(html).toBe(ref.codeToHtml(code, {
      lang: 'latex',
      theme: 'vitesse-light',
    }))

    const singleton = await shiki.getSingletonHighlighter()
    expect(singleton.getLoadedLanguages()).toEqual(
      expect.arrayContaining([
        'latex',
        'cpp',
        'csharp',
        'fsharp',
      ]),
    )
    singleton.dispose()
  })

  it('returns undefined for untracked elements and preserves overloads in getLastGrammarState shorthand', async () => {
    const shiki = await import('../src')

    const untrackedTokens: ThemedToken[][] = [
      [
        { content: 'const x = 1', offset: 0 },
      ],
    ]
    const untrackedTokensPromise = shiki.getLastGrammarState(untrackedTokens)
    expectTypeOf(untrackedTokensPromise).toEqualTypeOf<Promise<GrammarState | undefined>>()
    expect(await untrackedTokensPromise).toBeUndefined()

    const untrackedHast: Root = { type: 'root', children: [] }
    const untrackedHastPromise = shiki.getLastGrammarState(untrackedHast)
    expectTypeOf(untrackedHastPromise).toEqualTypeOf<Promise<GrammarState | undefined>>()
    expect(await untrackedHastPromise).toBeUndefined()

    const trackedTokens = await shiki.codeToTokensBase('let value:', {
      lang: 'ts',
      theme: 'vitesse-light',
    })
    const trackedTokensState = await shiki.getLastGrammarState(trackedTokens)
    expect(trackedTokensState).toBeDefined()
    expect(trackedTokensState?.lang).toBe('typescript')
    expect(trackedTokensState?.getScopes()).toContain('meta.type.annotation.ts')

    const trackedHast = await shiki.codeToHast('let value:', {
      lang: 'ts',
      theme: 'vitesse-light',
    })
    const trackedHastState = await shiki.getLastGrammarState(trackedHast)
    expect(trackedHastState).toBeDefined()
    expect(trackedHastState?.lang).toBe('typescript')
    expect(trackedHastState?.getScopes()).toContain('meta.type.annotation.ts')

    const stringStatePromise = shiki.getLastGrammarState('let value:', {
      lang: 'ts',
      theme: 'vitesse-light',
    })
    expectTypeOf(stringStatePromise).toEqualTypeOf<Promise<GrammarState>>()
    const stringState = await stringStatePromise
    expect(stringState.getScopes()).toContain('meta.type.annotation.ts')

    const singleton = await shiki.getSingletonHighlighter()
    singleton.dispose()
  })
})
