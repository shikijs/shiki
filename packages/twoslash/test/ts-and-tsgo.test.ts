import { createRequire } from 'node:module'
import { dirname } from 'node:path'
import { pathToFileURL } from 'node:url'
import { codeToHtml } from 'shiki'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import { transformerTwoslash } from '../src'

const require = createRequire(import.meta.url)

async function loadTsgo() {
  const packageDirectory = dirname(require.resolve('typescript-7/package.json'))
  const mod = await import(pathToFileURL(require.resolve('typescript-7')).href)
  return {
    tsModule: mod.default ?? mod,
    tsPackageDirectory: packageDirectory,
  }
}

describe('transformerTwoslash: TypeScript runtimes', () => {
  const sample = 'let a = 123\n//  ^?'

  it('works with TypeScript', async () => {
    const html = await codeToHtml(sample, {
      lang: 'ts',
      theme: 'vitesse-dark',
      transformers: [
        transformerTwoslash({
          cache: false,
          tsModule: ts,
        }),
      ],
    })

    expect(html).toContain('twoslash-popup-code')
    expect(html).toContain('number')
  })

  it('works with tsgo', async () => {
    const { tsModule, tsPackageDirectory } = await loadTsgo()

    const html = await codeToHtml(sample, {
      lang: 'ts',
      theme: 'vitesse-dark',
      transformers: [
        transformerTwoslash({
          cache: false,
          tsModule: tsModule as any,
          tsPackageDirectory,
        }),
      ],
    })

    expect(html).toContain('twoslash-popup-code')
    expect(html).toContain('number')
  })
})
