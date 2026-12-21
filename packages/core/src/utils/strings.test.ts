/* eslint-disable style/no-tabs */
import type { HighlighterGeneric } from '@shikijs/types'
import { describe, expect, it } from 'vitest'
import { guessEmbeddedLanguages, splitLines } from '.'

function createMockHighlighter(options: {
  bundled?: string[]
  loaded?: Record<string, string>
  aliases?: Record<string, string>
} = {}): HighlighterGeneric<any, any> {
  const bundled = Object.fromEntries((options.bundled ?? []).map(name => [name, {}]))
  const loaded = options.loaded ?? {}
  const aliases = options.aliases ?? {}

  return {
    resolveLangAlias: (lang: string) => aliases[lang] ?? lang,
    getLoadedLanguages: () => Object.keys(loaded),
    getLanguage: (name: string) => ({ name: loaded[name] ?? name }),
    getBundledLanguages: () => bundled,
  } as unknown as HighlighterGeneric<any, any>
}

describe('splitLines', () => {
  it('splitLines', () => {
    const lines = [
      '\t*/\r',
      '\tpublic void setTestingRefNum(long l) {\r',
      '\ttestingRefNum = l;\r',
      '\t}\r',
    ]
    const code = lines.join('\n')

    const resultWithEnding = splitLines(code, true)
    const resultWithoutEnding = splitLines(code, false)
    const reconstructed = resultWithEnding.map(([line]) => line).join('')
    expect(reconstructed).toBe(code)
    // the offset should be the same
    expect(resultWithoutEnding.map(i => i[1]))
      .toEqual(resultWithEnding.map(i => i[1]))
    expect(resultWithEnding).toMatchInlineSnapshot(`
      [
        [
          "	*/
      ",
          0,
        ],
        [
          "	public void setTestingRefNum(long l) {
      ",
          5,
        ],
        [
          "	testingRefNum = l;
      ",
          46,
        ],
        [
          "	}
      ",
          67,
        ],
      ]
    `)
  })

  it('handles empty string', () => {
    const result = splitLines('', false)
    expect(result).toEqual([
      ['', 0],
    ])

    const resultWithEnding = splitLines('', true)
    expect(resultWithEnding).toEqual([
      ['', 0],
    ])
  })

  it('handles single line without newline', () => {
    const result = splitLines('hello world', false)
    expect(result).toEqual([
      ['hello world', 0],
    ])
  })

  it('handles different line endings', () => {
    // Unix style \n
    const unix = splitLines('line1\nline2', true)
    expect(unix).toEqual([
      ['line1\n', 0],
      ['line2', 6],
    ])

    // Windows style \r\n
    const windows = splitLines('line1\r\nline2', true)
    expect(windows).toEqual([
      ['line1\r\n', 0],
      ['line2', 7],
    ])
  })

  it('preserves offsets correctly for multiline code', () => {
    const code = 'abc\ndef\nghi'
    const result = splitLines(code, false)
    expect(result[0][1]).toBe(0) // 'abc' starts at 0
    expect(result[1][1]).toBe(4) // 'def' starts at 4 (after 'abc\n')
    expect(result[2][1]).toBe(8) // 'ghi' starts at 8 (after 'abc\ndef\n')
  })
})

describe('guessEmbeddedLanguages', () => {
  it('detects languages from Vue SFC with double quotes', () => {
    const code = '<template lang="pug"></template><script lang="typescript"></script>'
    const langs = guessEmbeddedLanguages(code, undefined)
    expect(langs).toContain('pug')
    expect(langs).toContain('typescript')
  })

  it('detects languages from Vue SFC with single quotes', () => {
    const code = '<template lang=\'pug\'></template><script lang=\'ts\'></script>'
    const langs = guessEmbeddedLanguages(code, undefined)
    expect(langs).toContain('pug')
    expect(langs).toContain('ts')
  })

  it('detects languages with colon prefix (Vue v-bind)', () => {
    const code = '<component :lang="javascript"></component>'
    const langs = guessEmbeddedLanguages(code, undefined)
    expect(langs).toContain('javascript')
  })

  it('detects languages from markdown code blocks', () => {
    const code = '```typescript\nconst x = 1\n```\n\n~~~python\nprint("hi")\n~~~'
    const langs = guessEmbeddedLanguages(code, undefined)
    expect(langs).toContain('typescript')
    expect(langs).toContain('python')
  })

  it('detects languages from LaTeX environments', () => {
    const code = '\\begin{equation}\\end{equation}\\begin{align}\\end{align}'
    const langs = guessEmbeddedLanguages(code, undefined)
    expect(langs).toContain('equation')
    expect(langs).toContain('align')
  })

  it('detects languages from script type attribute', () => {
    const code = '<script type="text/javascript">alert("hi")</script>'
    const langs = guessEmbeddedLanguages(code, undefined)
    expect(langs).toContain('javascript')
  })

  it('detects languages from script type with application/ prefix', () => {
    const code = '<script type="application/typescript">const x = 1</script>'
    const langs = guessEmbeddedLanguages(code, undefined)
    expect(langs).toContain('typescript')
  })

  it('normalizes languages to lowercase', () => {
    const code = '<script lang="TypeScript"></script>```JavaScript\ncode\n```'
    const langs = guessEmbeddedLanguages(code, undefined)
    expect(langs).toContain('typescript')
    expect(langs).toContain('javascript')
  })

  it('handles empty code', () => {
    const langs = guessEmbeddedLanguages('', undefined)
    expect(langs).toEqual([])
  })

  it('returns unique languages only', () => {
    const code = '```js\n```\n```js\n```\n```javascript\n```'
    const langs = guessEmbeddedLanguages(code, undefined)
    const jsCount = langs.filter(l => l === 'js').length
    const javascriptCount = langs.filter(l => l === 'javascript').length
    // Should only appear once each
    expect(jsCount).toBe(1)
    expect(javascriptCount).toBe(1)
  })

  it('handles mixed case and whitespace', () => {
    const code = '<script lang="  TypeScript  "></script>'
    const langs = guessEmbeddedLanguages(code, undefined)
    expect(langs).toContain('typescript')
  })

  it('handles complex Vue SFC', () => {
    const code = `
        <template lang="pug">
          div Hello
        </template>
        <script lang="ts">
          const x = 1
        </script>
        <style lang="scss">
          .test { color: red; }
        </style>
      `
    const langs = guessEmbeddedLanguages(code, undefined)
    expect(langs).toContain('pug')
    expect(langs).toContain('ts')
    expect(langs).toContain('scss')
  })

  it('detects yaml from frontmatter', () => {
    const code = '---\nfoo: bar\n---\n\n# Title'
    const langs = guessEmbeddedLanguages(code, undefined)
    expect(langs).toContain('yaml')
  })

  it('detects yaml from frontmatter with only frontmatter', () => {
    const code = '---\nfoo: bar\n---'
    const langs = guessEmbeddedLanguages(code, undefined)
    expect(langs).toContain('yaml')
  })

  it('detects yaml from frontmatter with CRLF line endings', () => {
    const code = '---\r\nfoo: bar\r\n---\r\n'
    const langs = guessEmbeddedLanguages(code, undefined)
    expect(langs).toContain('yaml')
  })

  it('does not detect yaml when there is no frontmatter', () => {
    const code = '# Title\n\nSome text\n\n---\n\nMore text after a horizontal rule'
    const langs = guessEmbeddedLanguages(code, undefined)
    expect(langs).not.toContain('yaml')
  })

  it('does not detect yaml when frontmatter delimiters are not at the start', () => {
    const code = '# Title\n---\nfoo: bar\n---'
    const langs = guessEmbeddedLanguages(code, undefined)
    expect(langs).not.toContain('yaml')
  })

  it('handles markdown with multiple code blocks', () => {
    const code = `
# Title

\`\`\`typescript
const foo = 'bar'
\`\`\`

\`\`\`javascript
const baz = 'qux'
\`\`\`

~~~python
print("hello")
~~~
      `
    const langs = guessEmbeddedLanguages(code, undefined)
    expect(langs).toContain('typescript')
    expect(langs).toContain('javascript')
    expect(langs).toContain('python')
  })

  it('detects intrinsic tsx and optional toml frontmatter for mdx', () => {
    const jsxOnly = 'import { Card } from "./Card"\n\n<Card count={1 + 2} />'
    expect(guessEmbeddedLanguages(jsxOnly, 'mdx')).toContain('tsx')
    expect(guessEmbeddedLanguages('# Plain heading', 'mdx')).toContain('tsx')

    const withToml = '+++\ntitle = "Post"\n+++\n\n# Hello'
    expect(guessEmbeddedLanguages(withToml, 'mdx')).toEqual(expect.arrayContaining(['tsx', 'toml']))

    const withTomlCrlf = '+++\r\ntitle = "Post"\r\n+++\r\n'
    expect(guessEmbeddedLanguages(withTomlCrlf, 'mdx')).toEqual(expect.arrayContaining(['tsx', 'toml']))

    const tomlOnly = '+++\ntitle = "Post"\n+++'
    expect(guessEmbeddedLanguages(tomlOnly, 'mdx')).toEqual(expect.arrayContaining(['tsx', 'toml']))

    const midDocPlus = '# Title\n+++\ntitle = "Not frontmatter"\n+++'
    expect(guessEmbeddedLanguages(midDocPlus, 'mdx')).not.toContain('toml')
    expect(guessEmbeddedLanguages(withToml, 'markdown')).not.toContain('toml')
  })

  it('does not add html-derivative unconditionally for markdown', () => {
    const code = '# Title\n\n<div class="foo">bar</div>'
    expect(guessEmbeddedLanguages(code, 'markdown')).toEqual([])
  })

  it('detects markdown from svelte @component doc comments', () => {
    const withDoc = '<!-- @component\n# Heading\n-->\n<script>let x = 1</script>'
    expect(guessEmbeddedLanguages(withDoc, 'svelte')).toContain('markdown')

    const compactDoc = '<!--@component Inline docs -->'
    expect(guessEmbeddedLanguages(compactDoc, 'svelte')).toContain('markdown')

    const plainComment = '<!-- regular comment -->\n<div>hello</div>'
    expect(guessEmbeddedLanguages(plainComment, 'svelte')).not.toContain('markdown')
  })

  it('detects pug and jade filter languages', () => {
    const code = [
      ':scss\r',
      '  body { color: red; }\r',
      ':sass \n',
      '  body\n',
      '    color: blue\n',
      ':stylus(compress=true)\n',
      '  body\n',
      '    color green\n',
      '  :coffee\n',
      '    console.log 1\n',
      'p inline:scss not a filter',
    ].join('\n')

    expect(guessEmbeddedLanguages(code, 'pug')).toEqual(
      expect.arrayContaining(['scss', 'sass', 'stylus', 'coffee']),
    )
    expect(guessEmbeddedLanguages(':scss\r\n  body { color: red; }\r\n', 'jade')).toContain('scss')
    expect(guessEmbeddedLanguages(':scss \n  body { color: red; }\n', 'pug')).toContain('scss')
    expect(guessEmbeddedLanguages(':scss(arg)\n  body { color: red; }\n', 'pug')).toContain('scss')
    expect(guessEmbeddedLanguages('p foo:scss', 'pug')).not.toContain('scss')
  })

  it('detects ruby and filter languages for haml', () => {
    expect(guessEmbeddedLanguages('= @user.name', 'haml')).toContain('ruby')

    const code = ':markdown\n  # Heading\n:sass\n  body\n    color: red\n:coffee\n  alert 1'
    expect(guessEmbeddedLanguages(code, 'haml')).toEqual(
      expect.arrayContaining(['ruby', 'markdown', 'sass', 'coffee']),
    )
  })

  it('detects source block languages for asciidoc and adoc', () => {
    const code = [
      '[source,python]',
      '----',
      'print(1)',
      '----',
      '[source,typescript,linenums]',
      '----',
      'const x = 1',
      '----',
      '[source, rust ]',
      '----',
      'fn main() {}',
      '----',
    ].join('\n')

    expect(guessEmbeddedLanguages(code, 'asciidoc')).toEqual(
      expect.arrayContaining(['python', 'typescript', 'rust']),
    )
    expect(guessEmbeddedLanguages('[source,python,linenums]\n----\n----', 'adoc')).toContain('python')
    expect(guessEmbeddedLanguages('[source, python ]\n----\n----', 'asciidoc')).toContain('python')
  })

  it('detects code block languages in latex environments', () => {
    const code = [
      '\\begin{minted}{python}',
      'print(1)',
      '\\end{minted}',
      '\\begin{minted}[linenos]{typescript}',
      'const x = 1',
      '\\end{minted}',
      '\\begin{pyglist}{rust}',
      'fn main() {}',
      '\\end{pyglist}',
      '\\begin{lstlisting}[language={python}]',
      'print(2)',
      '\\end{lstlisting}',
      '\\begin{lstlisting}[caption=Example, language = Go]',
      'func main() {}',
      '\\end{lstlisting}',
    ].join('\n')

    expect(guessEmbeddedLanguages(code, 'latex')).toEqual(
      expect.arrayContaining(['python', 'typescript', 'rust', 'go']),
    )
  })

  it('resolves uppercase built-in aliases, user langAlias targets, and special languages safely', () => {
    const highlighter = createMockHighlighter({
      bundled: [
        'mdx',
        'tsx',
        'typescript',
        'python',
        'scss',
        'ts',
        'asciidoc',
        'pug',
        'wikitext',
      ],
      loaded: {
        mdx: 'mdx',
        adoc: 'asciidoc',
        jade: 'pug',
        wiki: 'wikitext',
      },
      aliases: {
        mymdx: 'mdx',
        myts: 'typescript',
      },
    })

    expect(guessEmbeddedLanguages('[source,python]\n----\n----', 'ADOC', highlighter)).toContain('python')
    expect(guessEmbeddedLanguages(':scss\n  a { color: red; }', 'JADE', highlighter)).toContain('scss')
    expect(guessEmbeddedLanguages('<syntaxhighlight lang="ts">const x = 1</syntaxhighlight>', 'WIKI', highlighter)).toContain('ts')

    expect(guessEmbeddedLanguages('```myts\nconst x = 1\n```', 'mymdx', highlighter)).toEqual(
      expect.arrayContaining(['tsx', 'typescript']),
    )

    expect(() => guessEmbeddedLanguages('plain text', 'text', highlighter)).not.toThrow()
    expect(() => guessEmbeddedLanguages('plain text', 'plain', highlighter)).not.toThrow()
    expect(() => guessEmbeddedLanguages('plain text', 'ansi', highlighter)).not.toThrow()
    expect(() => guessEmbeddedLanguages('plain text', undefined, highlighter)).not.toThrow()
    expect(guessEmbeddedLanguages('plain text', 'text', highlighter)).toEqual([])
  })

  it('filters out Object.prototype keys and unbundled languages when highlighter is provided', () => {
    const highlighter = createMockHighlighter({
      bundled: ['mdx', 'tsx', 'yaml'],
      loaded: { mdx: 'mdx' },
    })

    const code = [
      '+++',
      'title = "Hello"',
      '+++',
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

    const langs = guessEmbeddedLanguages(code, 'mdx', highlighter)
    expect(langs).toEqual(['tsx'])
    expect(langs).not.toContain('constructor')
    expect(langs).not.toContain('toString')
    expect(langs).not.toContain('tostring')
    expect(langs).not.toContain('valueOf')
    expect(langs).not.toContain('valueof')
    expect(langs).not.toContain('toml')
  })

  it('handles multi-line and unclosed LaTeX option brackets in linear time', () => {
    const multiLine = [
      '\\begin{minted}[linenos,',
      'fontsize=\\small]{python}',
      'print(1)',
      '\\end{minted}',
      '\\begin{lstlisting}[caption={x},',
      'language = rust]',
      'fn main() {}',
      '\\end{lstlisting}',
    ].join('\n')

    expect(guessEmbeddedLanguages(multiLine, 'latex')).toEqual(
      expect.arrayContaining(['python', 'rust']),
    )

    const unclosedMinted = '\\begin{minted}['.repeat(4000)
    const unclosedLst = '\\begin{lstlisting}['.repeat(4000)

    const start = performance.now()
    expect(guessEmbeddedLanguages(unclosedMinted, 'latex')).toEqual(['minted'])
    expect(guessEmbeddedLanguages(unclosedLst, 'latex')).toEqual(['lstlisting'])
    expect(performance.now() - start).toBeLessThan(200)
  })

  it('handles prototype keys when resolveLangAlias returns non-string values', () => {
    const aliases: Record<string, string> = { myts: 'typescript' }
    const highlighter = {
      resolveLangAlias: (lang: string) => aliases[lang] ?? lang,
      getLoadedLanguages: () => ['mdx'],
      getLanguage: (name: string) => ({ name }),
      getBundledLanguages: () => ({ mdx: {}, typescript: {} }),
    } as unknown as HighlighterGeneric<any, any>

    const code = [
      '```myts',
      'const x = 1',
      '```',
      '```constructor',
      'bad',
      '```',
      '```__proto__',
      'bad',
      '```',
    ].join('\n')

    expect(() => guessEmbeddedLanguages(code, 'constructor', highlighter)).not.toThrow()
    expect(guessEmbeddedLanguages(code, 'constructor', highlighter)).toEqual(['typescript'])

    expect(() => guessEmbeddedLanguages(code, '__proto__', highlighter)).not.toThrow()
    expect(guessEmbeddedLanguages(code, '__proto__', highlighter)).toEqual(['typescript'])
  })

  it('detects punctuation-containing language IDs in asciidoc and latex and resolves aliases', () => {
    const adocCode = [
      '[source,c++]',
      '----',
      'int main() {}',
      '----',
      '[source,c#,linenums]',
      '----',
      'class Program {}',
      '----',
      '[source, f# ]',
      '----',
      'let x = 1',
      '----',
      '[source,objective-c++]',
      '----',
      '@interface Foo @end',
      '----',
    ].join('\n')

    expect(guessEmbeddedLanguages(adocCode, 'asciidoc')).toEqual(
      expect.arrayContaining(['c++', 'c#', 'f#', 'objective-c++']),
    )

    const latexCode = [
      '\\begin{minted}{c++}',
      'int main() {}',
      '\\end{minted}',
      '\\begin{minted}[linenos]{ c# }',
      'class Program {}',
      '\\end{minted}',
      '\\begin{pyglist}{f#}',
      'let x = 1',
      '\\end{pyglist}',
      '\\begin{lstlisting}[language={ c++ }]',
      'int x = 0;',
      '\\end{lstlisting}',
      '\\begin{lstlisting}[caption=Demo, language=objective-c++]',
      '@interface Foo @end',
      '\\end{lstlisting}',
    ].join('\n')

    expect(guessEmbeddedLanguages(latexCode, 'latex')).toEqual(
      expect.arrayContaining(['c++', 'c#', 'f#', 'objective-c++']),
    )

    const highlighter = createMockHighlighter({
      bundled: [
        'asciidoc',
        'latex',
        'cpp',
        'csharp',
        'fsharp',
        'objective-cpp',
      ],
      loaded: { asciidoc: 'asciidoc', latex: 'latex' },
      aliases: {
        'c++': 'cpp',
        'c#': 'csharp',
        'f#': 'fsharp',
        'objective-c++': 'objective-cpp',
      },
    })

    expect(guessEmbeddedLanguages(adocCode, 'asciidoc', highlighter)).toEqual(
      expect.arrayContaining([
        'cpp',
        'csharp',
        'fsharp',
        'objective-cpp',
      ]),
    )
    expect(guessEmbeddedLanguages(latexCode, 'latex', highlighter)).toEqual(
      expect.arrayContaining([
        'cpp',
        'csharp',
        'fsharp',
        'objective-cpp',
      ]),
    )
  })

  it('handles adversarial repeated empty language= attributes in lstlisting in linear time', () => {
    const adversarial = `\\begin{lstlisting}[${'language= ,'.repeat(4000)}`
    const start = performance.now()
    expect(guessEmbeddedLanguages(adversarial, 'latex')).toEqual(['lstlisting'])
    expect(performance.now() - start).toBeLessThan(200)
  })
})
