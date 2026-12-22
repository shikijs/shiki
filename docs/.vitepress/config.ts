import type { CodeToHastOptions, ShikiTransformer } from 'shiki'
import type { DefaultTheme } from 'vitepress'
import { bundledThemes } from 'shiki'
import { defineConfig } from 'vitepress'
import { groupIconMdPlugin } from 'vitepress-plugin-group-icons'

import { withMermaid } from 'vitepress-plugin-mermaid'
import { version } from '../../package.json'
import { transformerColorizedBrackets } from '../../packages/colorized-brackets/src'
import {
  transformerCompactLineOptions,
  transformerMetaDiff,
  transformerMetaErrorLevel,
  transformerMetaFocus,
  transformerMetaMap,
  transformerMetaWordHighlight,
  transformerNotationFold,
  transformerNotationHighlight,
  transformerNotationWordHighlight,
  transformerRemoveComments,
  transformerRemoveNotationEscape,
  transformerRenderIndentGuides,
  transformerRenderLineNumber,
  transformerRenderWhitespace,
} from '../../packages/transformers/src'
import { transformerColorHighlight } from '../../packages/transformers/src/color-highlight'
import { transformerInlayIconify } from '../../packages/transformers/src/inlay-iconify'
import { createTwoslashWithInlineCache } from '../../packages/vitepress-twoslash/src/cache-inline'
import { defaultHoverInfoProcessor } from '../../packages/vitepress-twoslash/src/index'
import vite from './vite.config'

const RE_SHIKIJS_CORE = /_shikijs_core\w*\./g
const RE_THEME_META = /\btheme:([\w,-]+)\b/
const RE_DECORATIONS_META = /^\/\/ @decorations:(.*)\n/
const RE_WHITESPACE = /\s+/

const removeNotationEscape = transformerRemoveNotationEscape()
const CONTEXT_HOOKS = [
  'tokens',
  'root',
  'pre',
  'code',
  'line',
  'span',
] as const
const DEMO_META_STRIP_HIGHLIGHT = new Set([
  'demo:meta-map',
  'demo:meta-diff',
  'demo:meta-focus',
  'demo:meta-error-level',
])

function hasMetaToken(raw: string | undefined, token: string): boolean {
  return raw
    ? raw.split(RE_WHITESPACE).includes(token)
    : false
}

function metaGated(
  token: string,
  transformer: ShikiTransformer,
  beforePreprocess?: (code: string, options: CodeToHastOptions) => string | void,
): ShikiTransformer {
  const gated: ShikiTransformer = {
    name: `shiki-docs:${token}`,
    enforce: transformer.enforce,
  }
  if (transformer.preprocess || beforePreprocess) {
    gated.preprocess = function (code, options) {
      if (!hasMetaToken(options.meta?.__raw, token))
        return
      const nextCode = beforePreprocess?.(code, options) ?? code
      return transformer.preprocess?.call(this, nextCode, options) ?? nextCode
    }
  }
  for (const hook of CONTEXT_HOOKS) {
    const fn = transformer[hook]
    if (fn) {
      ;(gated as Record<string, unknown>)[hook] = function (this: { options: CodeToHastOptions }, ...args: unknown[]) {
        if (!hasMetaToken(this.options.meta?.__raw, token))
          return
        return (fn as (...a: unknown[]) => unknown).apply(this, args)
      }
    }
  }
  if (transformer.postprocess) {
    gated.postprocess = function (html, options) {
      if (!hasMetaToken(options.meta?.__raw, token))
        return
      return transformer.postprocess!.call(this, html, options)
    }
  }
  return gated
}

const GUIDES = [
  { text: 'Getting Started', link: '/guide/' },
  { text: 'Installation & Usage', link: '/guide/install' },
  { text: 'Comparison', link: '/guide/comparison' },
  { text: 'Bundles', link: '/guide/bundles' },
  { text: 'Dual Themes', link: '/guide/dual-themes' },
  { text: 'Shorthands', link: '/guide/shorthands' },
  { text: 'Best Performance Practices', link: '/guide/best-performance' },
  { text: 'Decorations', link: '/guide/decorations' },
  { text: 'Transformers', link: '/guide/transformers' },
  { text: 'Theme Colors Manipulation', link: '/guide/theme-colors' },
  { text: 'RegExp Engines', link: '/guide/regex-engines' },
  { text: 'Synchronous Usage', link: '/guide/sync-usage' },
  { text: 'Grammar State', link: '/guide/grammar-state' },
  { text: 'Custom Themes', link: '/guide/load-theme' },
  { text: 'Custom Languages', link: '/guide/load-lang' },
  { text: 'Migration', link: '/guide/migrate' },
  { text: 'Compatibility Build', link: '/guide/compat' },
] as const satisfies (DefaultTheme.NavItemWithLink | DefaultTheme.SidebarItem)[]

const REFERENCES = [
  { text: 'Themes', link: '/themes' },
  { text: 'Languages', link: '/languages' },
  { text: 'JavaScript Engine Compatibility', link: '/references/engine-js-compat' },
] as const satisfies (DefaultTheme.NavItemWithLink | DefaultTheme.SidebarItem)[]

const INTEGRATIONS = [
  { text: 'TypeScript Twoslash', link: '/packages/twoslash' },
  { text: 'markdown-it', link: '/packages/markdown-it' },
  { text: 'markdown-exit', link: '/packages/markdown-exit' },
  { text: 'Rehype', link: '/packages/rehype' },
  { text: 'Monaco Editor', link: '/packages/monaco' },
  { text: 'VitePress', link: '/packages/vitepress' },
  { text: 'Nuxt', link: '/packages/nuxt' },
  { text: 'Next', link: '/packages/next' },
  { text: 'Astro', link: '/packages/astro' },
  { text: 'Common Transformers', link: '/packages/transformers' },
  { text: 'Colorized Brackets', link: '/packages/colorized-brackets' },
  { text: 'Magic Move', link: '/packages/magic-move' },
  { text: 'Stream', link: '/packages/stream' },
  { text: 'Codegen', link: '/packages/codegen' },
  { text: 'CLI', link: '/packages/cli' },
  { text: 'Community Projects', link: '/packages/community' },
] as const satisfies (DefaultTheme.NavItemWithLink | DefaultTheme.SidebarItem)[]

const BLOGS: DefaultTheme.NavItemWithLink[] = [
  { text: 'Shiki v4.0', link: '/blog/v4' },
  { text: 'Shiki v3.0', link: '/blog/v3' },
  { text: 'Shiki v2.0', link: '/blog/v2' },
  { text: 'The Evolution of Shiki v1.0', link: 'https://nuxt.com/blog/shiki-v1' },
]

const VERSIONS: (DefaultTheme.NavItemWithLink | DefaultTheme.NavItemChildren)[] = [
  { text: `v${version} (current)`, link: '/' },
  { text: `Release Notes`, link: 'https://github.com/shikijs/shiki/releases' },
  { text: `Contributing`, link: 'https://github.com/shikijs/shiki/blob/main/CONTRIBUTING.md' },
  {
    items: [
      { text: 'Migration from v3.0', link: '/blog/v4' },
      { text: 'Migration from v2.0', link: '/blog/v3' },
      { text: 'Migration from v1.0', link: '/blog/v2' },
      { text: 'Migration from v0.14', link: '/guide/migrate#migrate-from-v0-14' },
      { text: 'Migration from Shikiji', link: '/guide/migrate#migrate-from-shikiji' },
    ],
  },
]

const withTwoslashInlineCache = createTwoslashWithInlineCache({
  // errorRendering: 'hover',
  processHoverInfo(info) {
    return defaultHoverInfoProcessor(info)
      // Remove shiki_core namespace
      .replace(RE_SHIKIJS_CORE, '')
  },
})

// https://vitepress.dev/reference/site-config
export default withTwoslashInlineCache(withMermaid(defineConfig({
  title: 'Shiki',
  description: 'A beautiful and powerful syntax highlighter',
  markdown: {
    theme: {
      light: 'vitesse-light',
      dark: 'vitesse-dark',
    },
    async shikiSetup(shiki) {
      await shiki.loadTheme(...Object.keys(bundledThemes) as any)
    },
    codeTransformers: [
      transformerMetaWordHighlight(),
      transformerNotationWordHighlight({
        matchAlgorithm: 'v3',
      }),
      transformerNotationFold({
        matchRegion: false,
      }),
      {
        // Render custom themes with codeblocks
        name: 'shiki:inline-theme',
        preprocess(code, options) {
          const match = options.meta?.__raw?.match(RE_THEME_META)
          if (!match?.[1])
            return
          const theme = match[1]
          const themes = theme.split(',').map(i => i.trim())
          if (!themes.length)
            return
          if (themes.length === 1) {
            // @ts-expect-error anyway
            delete options.themes
            // @ts-expect-error anyway
            options.theme = themes[0]
          }
          else if (themes.length === 2) {
            // @ts-expect-error anyway
            delete options.theme
            // @ts-expect-error anyway
            options.themes = {
              light: themes[0],
              dark: themes[1],
            }
          }
          else {
            throw new Error(`Only 1 or 2 themes are supported, got ${themes.length}`)
          }
          return code
        },
      },
      {
        name: 'shiki:inline-decorations',
        preprocess(code, options) {
          code = code.replace(RE_DECORATIONS_META, (_match, decorations) => {
            options.decorations ||= []
            options.decorations.push(...JSON.parse(decorations))
            return ''
          })
          return code
        },
      },
      {
        name: 'shiki-docs:remove-notation-escape',
        code(hast) {
          if (hasMetaToken(this.options.meta?.__raw, 'demo:raw-escape'))
            return
          return removeNotationEscape.code!.call(this, hast)
        },
      },
      transformerColorizedBrackets({ explicitTrigger: true }),
      metaGated('demo:notation-highlight', transformerNotationHighlight()),
      metaGated('demo:fold-region', transformerNotationFold({ matchRegion: true })),
      // Inject real tabs on the `tab()` line so the markdown block stays ESLint/Prettier-clean
      metaGated('demo:whitespace', transformerRenderWhitespace(), code => code.replace('  tab()', '\t\ttab()')),
      metaGated('demo:indent-guides', transformerRenderIndentGuides()),
      metaGated('demo:line-number', transformerRenderLineNumber()),
      {
        // Strip stray `.highlighted` classes added by VitePress's bundled `@shikijs/transformers@4.5.0`
        // `transformerMetaHighlight` on `key={...}` meta syntax before our workspace `demo:meta-*` transformers run.
        name: 'shiki-docs:strip-stray-meta-highlight',
        code(hast) {
          const tokens = this.options.meta?.__raw?.split(RE_WHITESPACE)
          if (!tokens?.some(t => DEMO_META_STRIP_HIGHLIGHT.has(t)))
            return
          for (const child of hast.children) {
            if (child.type === 'element' && Array.isArray(child.properties.class)) {
              child.properties.class = child.properties.class.filter(c => c !== 'highlighted')
            }
          }
        },
      },
      metaGated('demo:meta-map', transformerMetaMap({
        classMap: {
          note: ['highlighted', 'note'],
        },
        classActivePre: 'has-notes',
      })),
      metaGated('demo:meta-diff', transformerMetaDiff()),
      metaGated('demo:meta-focus', transformerMetaFocus({
        classActiveLine: 'has-focus',
        classActivePre: 'has-focused-lines',
      })),
      metaGated('demo:meta-error-level', transformerMetaErrorLevel()),
      metaGated('demo:compact-line-options', transformerCompactLineOptions([
        {
          line: 2,
          classes: ['highlighted'],
        },
      ])),
      metaGated('demo:remove-comments', transformerRemoveComments(), (_code, options) => {
        options.includeExplanation = 'scopeName'
      }),
      metaGated('demo:inlay-iconify', transformerInlayIconify()),
      metaGated('demo:color-highlight', transformerColorHighlight()),
    ],
    languages: ['js', 'jsx', 'ts', 'tsx', 'html'],
    config: (md) => {
      md.use(groupIconMdPlugin)
    },
  },

  cleanUrls: true,
  vite: vite as any,
  themeConfig: {
    logo: '/logo.svg',
    nav: [
      {
        text: 'Guide',
        items: [
          {
            items: GUIDES,
          },
        ],
      },
      {
        text: 'Integrations',
        items: INTEGRATIONS,
      },
      {
        text: 'References',
        items: REFERENCES,
      },
      {
        text: 'Blog',
        items: BLOGS,
      },
      {
        text: `v${version}`,
        items: VERSIONS,
      },
    ],

    sidebar: [
      {
        text: 'Guide',
        items: GUIDES,
      },
      {
        text: 'Integrations',
        items: INTEGRATIONS,
      },
      {
        text: 'References',
        items: REFERENCES,
      },
    ] satisfies DefaultTheme.SidebarItem[],

    editLink: {
      pattern: 'https://github.com/shikijs/shiki/edit/main/docs/:path',
      text: 'Suggest changes to this page',
    },
    search: {
      provider: 'local',
    },

    socialLinks: [
      { icon: 'bluesky', link: 'https://bsky.app/profile/shiki.style' },
      { icon: 'github', link: 'https://github.com/shikijs/shiki' },
    ],

    footer: {
      message: 'Released under the MIT License.',
      copyright: 'Copyright © 2021 Pine Wu, 2023-PRESENT Anthony Fu.',
    },
  },

  locales: {
    root: {
      label: 'English',
    },
    zh: {
      label: '简体中文 (Community)',
      link: 'https://shiki.tmrs.site',
    },
  },

  head: [
    [
      'meta',
      { name: 'theme-color', content: '#ffffff' },
    ],
    [
      'link',
      { rel: 'icon', href: '/logo.svg', type: 'image/svg+xml' },
    ],
    [
      'meta',
      { name: 'author', content: 'Pine Wu, Anthony Fu' },
    ],
    [
      'meta',
      { property: 'og:title', content: 'Shiki' },
    ],
    [
      'meta',
      { property: 'og:image', content: 'https://shiki.style/og.png' },
    ],
    [
      'meta',
      { property: 'og:description', content: 'A beautiful yet powerful syntax highlighter' },
    ],
    [
      'meta',
      { name: 'twitter:card', content: 'summary_large_image' },
    ],
    [
      'meta',
      { name: 'twitter:image', content: 'https://shiki.style/og.png' },
    ],
    [
      'meta',
      { name: 'viewport', content: 'width=device-width, initial-scale=1.0, viewport-fit=cover' },
    ],
  ],
})))
