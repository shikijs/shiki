import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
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

const javascript = ['javascript', 'js', 'cjs', 'mjs']
const shell = [
  'shellscript',
  'bash',
  'sh',
  'shell',
  'zsh',
]
const typescript = ['typescript', 'ts', 'cts', 'mts']

it.for([
  {
    langs: ['bash', 'sh', 'ts'],
    canonical: ['shellscript', 'ts'],
    entries: shell.concat(typescript),
  },
  {
    langs: ['ts', 'bash', 'typescript'],
    canonical: ['ts', 'shellscript'],
    entries: typescript.concat(shell),
  },
  {
    langs: ['js', 'javascript'],
    canonical: ['javascript'],
    entries: javascript,
  },
  {
    langs: ['javascript', 'js'],
    canonical: ['javascript'],
    entries: javascript,
  },
] as const)('deduplicates $langs', async ({ langs, canonical, entries }, { onTestFinished }) => {
  const options = {
    engine: 'javascript',
    themes: ['github-dark'],
    format: false,
  } as const
  const { code: ts } = await codegen({ ...options, langs })
  const { code: js } = await codegen({ ...options, langs, typescript: false })
  expect(ts).toBe((await codegen({ ...options, langs: canonical })).code)
  expect(js).toBe((await codegen({ ...options, langs: canonical, typescript: false })).code)
  expect(ts).toContain(`type BundledLanguage = ${entries.map(name => `'${name}'`).join(' | ')}\n`)
  for (const code of [ts, js]) {
    const loaders = code.matchAll(/"([^"]+)": .*\/langs\//g)
    expect(Array.from(loaders, match => match[1])).toEqual(entries)
  }

  const dir = await mkdtemp(join(import.meta.dirname, '../../shiki/.codegen-'))
  onTestFinished(() => rm(dir, { recursive: true }))
  const file = join(dir, 'bundle.mjs')
  await writeFile(file, js)
  const { codeToHtml } = await import(pathToFileURL(file).href)
  for (const lang of entries)
    expect(await codeToHtml('echo 42', { lang, theme: 'github-dark' })).toContain('<span style=')
})
