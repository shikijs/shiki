import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { codeToHtml } from 'shiki'
import { expect, it } from 'vitest'
import { codegen } from '../src'

it('should work', async () => {
  const langs = ['javascript', 'ts', 'tsx'] as const
  const themes = ['nord', 'vitesse-dark'] as const

  await expect((await codegen({
    langs,
    themes,
    engine: 'oniguruma',
  })).code)
    .toMatchFileSnapshot('./__snapshots__/basic-oniguruma.ts')

  await expect((await codegen({
    langs,
    themes,
    typescript: false,
    engine: 'oniguruma',
  })).code)
    .toMatchFileSnapshot('./__snapshots__/basic-oniguruma-js.js')

  await expect((await codegen({
    langs,
    themes,
    engine: 'javascript-raw',
    precompiled: true,
    shorthands: false,
  })).code)
    .toMatchFileSnapshot('./__snapshots__/basic-precompiled.ts')
})

it('highlights bundled languages in Markdown fences on the first call', async ({ onTestFinished }) => {
  const { code } = await codegen({
    langs: ['markdown', 'javascript'],
    themes: ['github-dark'],
    engine: 'javascript',
    typescript: false,
  })
  const dir = await mkdtemp(join(import.meta.dirname, '../../shiki/.codegen-'))
  onTestFinished(() => rm(dir, { recursive: true, force: true }))
  const file = join(dir, 'doc.mjs')
  await writeFile(file, code)
  const bundle = await import(pathToFileURL(file).href)

  const markdown = '```js\nconst x = 1\n```'
  const options = { lang: 'markdown', theme: 'github-dark' } as const
  const first = await bundle.codeToHtml(markdown, options)
  await bundle.codeToHtml('const x = 1', { ...options, lang: 'js' })
  expect(first).toBe(await bundle.codeToHtml(markdown, options))
  expect(first).toBe(await codeToHtml(markdown, options))
})
