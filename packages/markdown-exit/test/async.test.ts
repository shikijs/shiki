import type { ShikiTransformerAsync } from 'shiki'
import fs from 'node:fs/promises'
import { createMarkdownExit } from 'markdown-exit'
import { codeToHtml, createHighlighter } from 'shiki'
import { expect, it } from 'vitest'
import markdownExitShiki, { fromAsyncCodeToHtml, fromHighlighter, fromHighlighterAsync } from '../src'

it('async', { timeout: 10_000 }, async () => {
  const md = createMarkdownExit()
  md.use(fromAsyncCodeToHtml(codeToHtml, {
    themes: {
      light: 'vitesse-light',
      dark: 'vitesse-dark',
    },
  }))

  const result = await md.renderAsync(await fs.readFile(new URL('./fixtures/a.md', import.meta.url), 'utf-8'))

  await expect(result).toMatchFileSnapshot('./fixtures/a.async.out.html')
})

it('supports ShikiTransformerAsync across async entry points', { timeout: 10_000 }, async () => {
  const asyncTransformer: ShikiTransformerAsync = {
    name: 'md-exit-async',
    async preprocess(code) {
      await Promise.resolve()
      return code.replace('hello', 'async-exit')
    },
    async postprocess(html) {
      await Promise.resolve()
      return `${html}<!--md-exit-post-->`
    },
  }

  // 1. fromAsyncCodeToHtml
  const md1 = createMarkdownExit()
  md1.use(fromAsyncCodeToHtml(codeToHtml, {
    theme: 'vitesse-light',
    transformers: [asyncTransformer],
  }))
  const html1 = await md1.renderAsync('```js\nconst msg = "hello"\n```\n')
  expect(html1).toContain('async-exit')
  expect(html1).toContain('<!--md-exit-post-->')

  // 2. default export
  const md2 = createMarkdownExit()
  md2.use(markdownExitShiki({
    theme: 'vitesse-light',
    transformers: [asyncTransformer],
  }))
  const html2 = await md2.renderAsync('```js\nconst msg = "hello"\n```\n')
  expect(html2).toBe(html1)

  // 3. fromHighlighterAsync
  using highlighter = await createHighlighter({
    themes: ['vitesse-light'],
    langs: ['js'],
  })
  const md3 = createMarkdownExit()
  md3.use(fromHighlighterAsync(highlighter, {
    theme: 'vitesse-light',
    transformers: [asyncTransformer],
  }))
  const html3 = await md3.renderAsync('```js\nconst msg = "hello"\n```\n')
  expect(html3).toBe(html1)

  // Compile-time rejection on sync fromHighlighter
  if (false as boolean) {
    fromHighlighter(highlighter, {
      theme: 'vitesse-light',
      // @ts-expect-error sync fromHighlighter must reject ShikiTransformerAsync
      transformers: [asyncTransformer],
    })
  }
})
