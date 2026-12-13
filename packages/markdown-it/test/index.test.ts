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
