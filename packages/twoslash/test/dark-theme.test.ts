import fs from 'node:fs/promises'
import { codeToHtml } from 'shiki'
import { describe, expect, it } from 'vitest'
import { transformerTwoslash } from '../src'

describe('twoslash dark theme support (#1290)', () => {
  const generatedTypeCode = `// @filename: gen.ts
export type Types = "foo" | "bar"
// @filename: main.ts
// ---cut---
import { Types } from "./gen.ts";

// @noErrors
const bar: Types = ";
//                  ^|`

  it('exposes theme background as --twoslash-theme-bg for single dark theme', async () => {
    const html = await codeToHtml(generatedTypeCode, {
      lang: 'ts',
      transformers: [
        transformerTwoslash(),
      ],
      colorsRendering: 'css-vars',
      defaultColor: 'dark',
      theme: 'night-owl',
    })

    expect(html).toContain('--twoslash-theme-bg:#011627')
    expect(html).toContain('twoslash-completion-list')
    expect(html).toContain('twoslash-popup-container')
  })

  it('exposes dark theme background when defaultColor is dark', async () => {
    const html = await codeToHtml('const x = 1\n//    ^?', {
      lang: 'ts',
      transformers: [
        transformerTwoslash(),
      ],
      themes: {
        light: 'vitesse-light',
        dark: 'vitesse-dark',
      },
      defaultColor: 'dark',
    })

    expect(html).toContain('--twoslash-theme-bg:#121212')
  })

  it('exposes light-dark() background when defaultColor is light-dark()', async () => {
    const html = await codeToHtml('const x = 1\n//    ^?', {
      lang: 'ts',
      transformers: [
        transformerTwoslash(),
      ],
      themes: {
        light: 'vitesse-light',
        dark: 'vitesse-dark',
      },
      defaultColor: 'light-dark()',
    })

    expect(html).toContain('--twoslash-theme-bg:light-dark(#ffffff, #121212)')
  })

  it('does not emit --twoslash-theme-bg when theme is none or defaultColor is false', async () => {
    const htmlNone = await codeToHtml('const x = 1', {
      lang: 'ts',
      transformers: [
        transformerTwoslash(),
      ],
      theme: 'none',
    })
    expect(htmlNone).not.toContain('--twoslash-theme-bg')

    const htmlCssVars = await codeToHtml('const x = 1', {
      lang: 'ts',
      transformers: [
        transformerTwoslash(),
      ],
      themes: {
        light: 'vitesse-light',
        dark: 'vitesse-dark',
      },
      defaultColor: false,
    })
    expect(htmlCssVars).not.toContain('--twoslash-theme-bg')
  })

  it('style-rich.css supports theme-derived and dark-mode popup backgrounds without breaking overrides', async () => {
    const css = await fs.readFile(new URL('../style-rich.css', import.meta.url), 'utf-8')

    expect(css).not.toMatch(/--twoslash-popup-bg:\s*#f8f8f8/)
    expect(css).toContain('var(--twoslash-popup-bg, var(--twoslash-popup-bg-fallback))')
    expect(css).toContain('--twoslash-popup-bg-fallback: var(--twoslash-theme-bg, var(--shiki-light-bg, #f8f8f8))')
    expect(css).toContain('.dark .twoslash')
    expect(css).toContain('[data-theme=\'dark\'] .twoslash')
    expect(css).toContain('--twoslash-popup-bg-fallback: var(--shiki-dark-bg, var(--twoslash-theme-bg, #1e1e1e))')
  })
})
