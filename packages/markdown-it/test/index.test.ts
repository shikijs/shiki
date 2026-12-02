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
