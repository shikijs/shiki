import type { IconUsage, TransformerInlayIconifyOptions } from '../src/inlay-iconify'
import { codeToHtml } from 'shiki'
import { describe, expect, it } from 'vitest'
import {
  defaultCollections,
  detectIconUsage,
  transformerInlayIconify,
} from '../src/inlay-iconify'

const fixture1 = `
<div class="i-carbon:car" />
<Icon name="i-ph:acorn-duotone" />
<span i-logos-vue />
<i icon="i-svg-spinners-clock" />
`

describe('transformerInlayIconify', () => {
  it('has the expected transformer name', () => {
    const transformer = transformerInlayIconify()
    expect(transformer.name).toBe('@shikijs/transformers:inlay-iconify')
  })

  it('detects icon usages', () => {
    const re = new RegExp(
      `\\b(?:i-)?(?:${defaultCollections.join('|')})[:-][-\\w.]+\\b`,
      'g',
    )
    const usages: IconUsage[] = detectIconUsage(fixture1, re)
    expect(usages).toEqual([
      {
        start: 13,
        end: 25,
        name: 'i-carbon:car',
      },
      {
        start: 42,
        end: 60,
        name: 'i-ph:acorn-duotone',
      },
      {
        start: 71,
        end: 82,
        name: 'i-logos-vue',
      },
      {
        start: 95,
        end: 115,
        name: 'i-svg-spinners-clock',
      },
    ])
  })

  it('renders inlay icon elements in highlighted html', async () => {
    const html = await codeToHtml(fixture1, {
      lang: 'html',
      theme: 'vitesse-dark',
      transformers: [
        transformerInlayIconify(),
      ],
    })

    expect(html).toContain('<span class="i-carbon:car shiki-inlay-iconify"></span>')
    expect(html).toContain('<span class="i-ph:acorn-duotone shiki-inlay-iconify"></span>')
    expect(html).toContain('<span class="i-logos-vue shiki-inlay-iconify"></span>')
    expect(html).toContain('<span class="i-svg-spinners-clock shiki-inlay-iconify"></span>')
  })

  it('preserves surrounding quotes and sibling tokens after matched icon names', async () => {
    const code = `<button class="i-carbon:car"></button>\n<div class="i-ph:acorn-duotone text-xl"></div>`
    const html = await codeToHtml(code, {
      lang: 'html',
      theme: 'vitesse-dark',
      transformers: [
        transformerInlayIconify(),
      ],
    })

    expect(html).toContain('<span class="i-carbon:car shiki-inlay-iconify"></span>')
    expect(html).toContain('<span class="i-ph:acorn-duotone shiki-inlay-iconify"></span>')
    const plainText = html
      .replace(/<[^>]+>/g, '')
      .replaceAll('&#x3C;', '<')
      .replaceAll('&lt;', '<')
      .replaceAll('&gt;', '>')
      .replaceAll('&quot;', '"')
    expect(plainText).toBe(code)
  })

  it('does not mutate caller-supplied prefix and collections arrays', () => {
    const prefix = ['', 'i-', 'icon-']
    const collections = ['ph', 'carbon', 'svg-spinners']

    transformerInlayIconify({ prefix, collections })

    expect(prefix).toEqual(['', 'i-', 'icon-'])
    expect(collections).toEqual(['ph', 'carbon', 'svg-spinners'])
  })

  it('escapes regex metacharacters in prefix and collections', async () => {
    const html = await codeToHtml(
      `const a = 'i+my.icons:home'\nconst b = 'iimyXicons:home'`,
      {
        lang: 'ts',
        theme: 'vitesse-dark',
        transformers: [
          transformerInlayIconify({
            prefix: ['i+'],
            collections: ['my.icons'],
          }),
        ],
      },
    )

    expect(html).toContain('<span class="i+my.icons:home shiki-inlay-iconify"></span>')
    expect(html).not.toContain('iimyXicons:home shiki-inlay-iconify')
  })

  it('supports custom class as string and array', async () => {
    const htmlSingle = await codeToHtml(`const icon = 'i-carbon:car'`, {
      lang: 'ts',
      theme: 'vitesse-dark',
      transformers: [
        transformerInlayIconify({
          class: 'my-icon',
        }),
      ],
    })
    expect(htmlSingle).toContain('<span class="i-carbon:car my-icon"></span>')

    const htmlArray = await codeToHtml(`const icon = 'i-carbon:car'`, {
      lang: 'ts',
      theme: 'vitesse-dark',
      transformers: [
        transformerInlayIconify({
          class: ['my-icon', 'inline-icon'],
        }),
      ],
    })
    expect(htmlArray).toContain('<span class="i-carbon:car my-icon inline-icon"></span>')
  })

  it('supports custom elementTag', async () => {
    const html = await codeToHtml(`const icon = 'i-carbon:car'`, {
      lang: 'ts',
      theme: 'vitesse-dark',
      transformers: [
        transformerInlayIconify({
          elementTag: 'i',
        }),
      ],
    })

    expect(html).toContain('<i class="i-carbon:car shiki-inlay-iconify"></i>')
  })

  it('supports custom prefix and collections', async () => {
    const html = await codeToHtml(
      `const a = 'icon-carbon:car'\nconst b = 'i-carbon:car'\nconst c = 'icon-ph:acorn'`,
      {
        lang: 'ts',
        theme: 'vitesse-dark',
        transformers: [
          transformerInlayIconify({
            prefix: ['icon-'],
            collections: ['carbon'],
          }),
        ],
      },
    )

    expect(html).toContain('<span class="icon-carbon:car shiki-inlay-iconify"></span>')
    expect(html).not.toContain('i-carbon:car shiki-inlay-iconify')
    expect(html).not.toContain('icon-ph:acorn shiki-inlay-iconify')
  })

  it('matches nothing when collections is empty', async () => {
    const html = await codeToHtml(`const a = 'i-carbon:car'`, {
      lang: 'ts',
      theme: 'vitesse-dark',
      transformers: [
        transformerInlayIconify({
          collections: [],
        }),
      ],
    })

    expect(html).not.toContain('shiki-inlay-iconify')
  })

  it('supports custom getElementProps and skipping via undefined/null', async () => {
    const options: TransformerInlayIconifyOptions = {
      getElementProps(name) {
        if (name === 'i-ph:acorn-duotone')
          return undefined
        if (name === 'i-logos-vue')
          return null
        return {
          'class': `custom ${name}`,
          'data-icon': name,
        }
      },
    }

    const html = await codeToHtml(fixture1, {
      lang: 'html',
      theme: 'vitesse-dark',
      transformers: [
        transformerInlayIconify(options),
      ],
    })

    expect(html).toContain('<span class="custom i-carbon:car" data-icon="i-carbon:car"></span>')
    expect(html).toContain('<span class="custom i-svg-spinners-clock" data-icon="i-svg-spinners-clock"></span>')
    expect(html).not.toContain('data-icon="i-ph:acorn-duotone"')
    expect(html).not.toContain('data-icon="i-logos-vue"')
  })

  it('passes the parsed collection and icon to getElementProps', async () => {
    const parsed: Record<string, unknown> = {}

    await codeToHtml(`${fixture1}<i class="i-simple-icons-github carbon:logo-github" />`, {
      lang: 'html',
      theme: 'vitesse-dark',
      transformers: [
        transformerInlayIconify({
          getElementProps(name, icon) {
            parsed[name] = icon
            return null
          },
        }),
      ],
    })

    expect(parsed).toEqual({
      'i-carbon:car': { collection: 'carbon', icon: 'car' },
      'i-ph:acorn-duotone': { collection: 'ph', icon: 'acorn-duotone' },
      'i-logos-vue': { collection: 'logos', icon: 'vue' },
      'i-svg-spinners-clock': { collection: 'svg-spinners', icon: 'clock' },
      'i-simple-icons-github': { collection: 'simple-icons', icon: 'github' },
      'carbon:logo-github': { collection: 'carbon', icon: 'logo-github' },
    })
  })

  it('only matches unprefixed names with a colon', async () => {
    const html = await codeToHtml(
      `<div class="ps-4 ps-1.5 map-pin" data-icon="map:airport" />`,
      {
        lang: 'html',
        theme: 'vitesse-dark',
        transformers: [
          transformerInlayIconify(),
        ],
      },
    )

    expect(html.match(/<span class="[^"]* shiki-inlay-iconify">/g)).toEqual([
      '<span class="map:airport shiki-inlay-iconify">',
    ])
  })

  it('does not backtrack onto hyphens when a hyphenated collection precedes a colon without an icon', async () => {
    const css = `--token-branded: red;\n/* heroicons-solid:home */`
    const htmlCss = await codeToHtml(css, {
      lang: 'css',
      theme: 'vitesse-dark',
      transformers: [
        transformerInlayIconify(),
      ],
    })
    expect(htmlCss.match(/<span class="[^"]* shiki-inlay-iconify">/g)).toEqual([
      '<span class="heroicons-solid:home shiki-inlay-iconify">',
    ])

    const yaml = `heroicons-solid:\n  enabled: true\n  icon: fa-solid:user`
    const htmlYaml = await codeToHtml(yaml, {
      lang: 'yaml',
      theme: 'vitesse-dark',
      transformers: [
        transformerInlayIconify({
          prefix: [''],
        }),
      ],
    })
    expect(htmlYaml.match(/<span class="[^"]* shiki-inlay-iconify">/g)).toEqual([
      '<span class="fa-solid:user shiki-inlay-iconify">',
    ])
  })

  it('only extracts collection and icon named groups in detectIconUsage', () => {
    const re = /\b(?<start>i-)(?<collection>carbon)(?<sep>:)(?<icon>car)\b/g
    expect(detectIconUsage('i-carbon:car', re)).toEqual([
      {
        start: 0,
        end: 12,
        name: 'i-carbon:car',
        collection: 'carbon',
        icon: 'car',
      },
    ])
  })
})
