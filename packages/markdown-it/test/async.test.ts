import fs from 'node:fs/promises'
import MarkdownItAsync from 'markdown-it-async'
import { codeToHtml } from 'shiki'
import { expect, it } from 'vitest'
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
