import type { ShikiTransformerAsync } from 'shiki'
import fs from 'node:fs/promises'
import MarkdownItAsync from 'markdown-it-async'
import { codeToHtml, createHighlighter } from 'shiki'
import { expect, it } from 'vitest'
import markdownItShiki, { fromHighlighter } from '../src'
import { fromAsyncCodeToHtml } from '../src/async'

it('async', { timeout: 10_000 }, async () => {
  const md = MarkdownItAsync()
  md.use(fromAsyncCodeToHtml(codeToHtml, {
    themes: {
      light: 'vitesse-light',
      dark: 'vitesse-dark',
    },
  }))

  const result = await md.renderAsync(await fs.readFile(new URL('./fixtures/a.md', import.meta.url), 'utf-8'))

  await expect(result).toMatchFileSnapshot('./fixtures/a.async.out.html')
})

it('async keeps attributes of the fence token', { timeout: 10_000 }, async () => {
  // https://github.com/shikijs/shiki/issues/852
  const md = MarkdownItAsync()
  md.core.ruler.push('test-fence-attrs', (state) => {
    for (const token of state.tokens) {
      if (token.type === 'fence')
        token.attrSet('data-filename', 'markdownit.js')
    }
  })
  md.use(fromAsyncCodeToHtml(codeToHtml, {
    theme: 'vitesse-light',
  }))

  const result = await md.renderAsync('```js\nconst a = 1\n```\n')

  expect(result).toContain('<code class="language-js" data-filename="markdownit.js">')
})

it('supports ShikiTransformerAsync in fromAsyncCodeToHtml and rejects it in sync fromHighlighter', { timeout: 10_000 }, async () => {
  const asyncTransformer: ShikiTransformerAsync = {
    name: 'md-it-async',
    async preprocess(code) {
      await Promise.resolve()
      return code.replace('hello', 'async-md-it')
    },
    async postprocess(html) {
      await Promise.resolve()
      return `${html}<!--md-it-post-->`
    },
  }

  const md = MarkdownItAsync()
  md.use(fromAsyncCodeToHtml(codeToHtml, {
    theme: 'vitesse-light',
    transformers: [asyncTransformer],
  }))

  const html = await md.renderAsync('```js\nconst msg = "hello"\n```\n')
  expect(html).toContain('async-md-it')
  expect(html).toContain('<!--md-it-post-->')

  using highlighter = await createHighlighter({
    themes: ['vitesse-light'],
    langs: ['js'],
  })

  const md2 = MarkdownItAsync()
  md2.use(fromAsyncCodeToHtml((code, opts) => highlighter.codeToHtmlAsync(code, opts), {
    theme: 'vitesse-light',
    transformers: [asyncTransformer],
  }))
  const html2 = await md2.renderAsync('```js\nconst msg = "hello"\n```\n')
  expect(html2).toBe(html)

  // Compile-time rejection on sync entry points
  if (false as boolean) {
    fromHighlighter(highlighter, {
      theme: 'vitesse-light',
      // @ts-expect-error sync fromHighlighter must reject ShikiTransformerAsync
      transformers: [asyncTransformer],
    })

    void markdownItShiki({
      theme: 'vitesse-light',
      // @ts-expect-error sync markdownItShiki must reject ShikiTransformerAsync
      transformers: [asyncTransformer],
    })
  }
})
