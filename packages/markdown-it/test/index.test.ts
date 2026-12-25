import fs from 'node:fs/promises'
import { transformerMetaHighlight } from '@shikijs/transformers'
import MarkdownIt from 'markdown-it'
import { createHighlighter } from 'shiki'
import { expect, it } from 'vitest'
import Shiki from '../src'
import { fromHighlighter } from '../src/core'

it('run for base', { timeout: 10_000 }, async () => {
  const md = MarkdownIt()
  using shiki = await createHighlighter({
    langs: ['js'],
    themes: ['vitesse-light', 'vitesse-dark'],
  })
  md.use(fromHighlighter(shiki, {
    themes: {
      light: 'vitesse-light',
      dark: 'vitesse-dark',
    },
    transformers: [
      transformerMetaHighlight(),
    ],
  }))

  const result = md.render(await fs.readFile(new URL('./fixtures/a.md', import.meta.url), 'utf-8'))

  await expect(result).toMatchFileSnapshot('./fixtures/a.out.html')
})

it('run for fallback language', { timeout: 10_000 }, async () => {
  const md = MarkdownIt()
  md.use(await Shiki({
    langs: ['js'],
    themes: {
      light: 'vitesse-light',
      dark: 'vitesse-dark',
    },
    fallbackLanguage: 'js',
    transformers: [
      transformerMetaHighlight(),
    ],
  }))

  const result = md.render(await fs.readFile(new URL('./fixtures/b.md', import.meta.url), 'utf-8'))

  await expect(result).toMatchFileSnapshot('./fixtures/b.out.html')
})

it('tracks languages and aliases added or removed after setup', async () => {
  const md = MarkdownIt()
  using h = await createHighlighter({
    langs: ['js'],
    themes: ['github-dark'],
  })
  md.use(fromHighlighter(h, { theme: 'github-dark', fallbackLanguage: 'js' }))

  const render = (lang: string) => md.render(`\`\`\`${lang}\nconst answer = 42\n\`\`\``)
  const fallback = render('js')
  expect(fallback).toContain('class="language-js"')
  expect(render('ts')).toBe(fallback)
  expect(render('demo')).toBe(fallback)

  h.setLangAlias('demo', 'ts')
  expect(render('demo')).toBe(fallback)

  await h.loadLanguage('ts')
  const ts = render('ts')
  expect(ts).toContain('class="language-ts"')
  expect(ts).toContain('<span style="color:')
  expect(render('demo')).toBe(ts.replace('language-ts', 'language-demo'))

  h.setLangAlias('demo', 'javascript')
  const demo = render('demo')
  expect(demo).toContain('class="language-demo"')
  expect(demo).toContain('<span style="color:')
  expect(demo).toBe(render('javascript').replace('language-javascript', 'language-demo'))

  h.setLangAlias('demo', null)
  expect(render('demo')).toBe(fallback)
  expect(render('ts')).toBe(ts)
})

it('does not apply fallback language to special languages', { timeout: 10_000 }, async () => {
  const md = MarkdownIt()
  using shiki = await createHighlighter({
    langs: ['js'],
    themes: ['vitesse-light'],
  })
  md.use(fromHighlighter(shiki, {
    theme: 'vitesse-light',
    fallbackLanguage: 'js',
  }))

  const result = md.render([
    '```',
    'const a = 1',
    '```',
    '```txt',
    'const b = 1',
    '```',
    '```ansi',
    '\u001B[31mred\u001B[0m',
    '```',
  ].join('\n'))

  expect(result).toContain('<code class="language-text"><span class="line"><span>const a = 1</span></span></code>')
  expect(result).toContain('<code class="language-txt"><span class="line"><span>const b = 1</span></span></code>')
  expect(result).toContain('<code class="language-ansi"><span class="line"><span style="color:#ab5959">red</span></span></code>')
})

it('run for default language', { timeout: 10_000 }, async () => {
  const md = MarkdownIt()
  md.use(await Shiki({
    themes: {
      light: 'vitesse-light',
      dark: 'vitesse-dark',
    },
    langs: ['js', 'ts'],
    defaultLanguage: 'js',
    transformers: [
      transformerMetaHighlight(),
    ],
  }))

  const result = md.render(await fs.readFile(new URL('./fixtures/c.md', import.meta.url), 'utf-8'))

  await expect(result).toMatchFileSnapshot('./fixtures/c.out.html')
})

it('lang-alias', async () => {
  const md = MarkdownIt()
  md.use(await Shiki({
    langs: ['js'],
    theme: 'vitesse-light',
    langAlias: {
      mylang: 'javascript',
      mylang2: 'js', // nested alias
    },
  }))

  const result = md.render(await fs.readFile(new URL('./fixtures/lang-alias.md', import.meta.url), 'utf-8'))

  await expect(result).toMatchFileSnapshot('./fixtures/lang-alias.out.html')
})

it('keeps attributes of the fence token', { timeout: 10_000 }, async () => {
  // https://github.com/shikijs/shiki/issues/852
  const md = MarkdownIt()
  // sets attributes on fences the way markdown-it-attrs does
  md.core.ruler.push('test-fence-attrs', (state) => {
    for (const token of state.tokens) {
      if (token.type === 'fence') {
        token.attrJoin('class', 'style-me')
        token.attrSet('data-filename', 'markdownit.js')
      }
    }
  })
  using shiki = await createHighlighter({
    langs: ['js'],
    themes: ['vitesse-light'],
  })
  md.use(fromHighlighter(shiki, {
    theme: 'vitesse-light',
  }))

  const result = md.render('```js\nconst a = 1\n```\n')

  expect(result).toContain('<code class="style-me language-js" data-filename="markdownit.js">')
})
