import type {
  BuiltinLanguage,
  BuiltinTheme,
  CodeOptionsMeta,
  CodeOptionsThemes,
  LanguageInput,
  ShikiTransformer,
  TransformerOptions,
  TransformerOptionsAsync,
} from 'shiki'

export interface MarkdownItShikiExtraOptions {
  /**
   * Custom meta string parser
   * Return an object to merge with `meta`
   */
  parseMetaString?: (
    metaString: string,
    code: string,
    lang: string,
  ) => Record<string, any> | undefined | null

  /**
   * markdown-it's highlight function will add a trailing newline to the code.
   *
   * This integration removes the trailing newline to the code by default,
   * you can turn this off by passing false.
   *
   * @default true
   */
  trimEndingNewline?: boolean

  /**
   * When lang of code block is empty string, it will work.
   *
   * @default 'text'
   */
  defaultLanguage?: LanguageInput | BuiltinLanguage

  /**
   * When lang of code block is not included in langs of options, it will be as a fallback lang.
   */
  fallbackLanguage?: LanguageInput | BuiltinLanguage
}

export type MarkdownItShikiSetupOptions
  = & CodeOptionsThemes<BuiltinTheme>
    & TransformerOptions
    & CodeOptionsMeta
    & MarkdownItShikiExtraOptions

export type MarkdownItShikiSetupOptionsAsync
  = & CodeOptionsThemes<BuiltinTheme>
    & TransformerOptionsAsync
    & CodeOptionsMeta
    & MarkdownItShikiExtraOptions

// the parts used here, shared by the markdown-it and markdown-it-async types
interface FenceToken {
  attrs: [string, string][] | null
}

interface FenceRenderer {
  renderer: {
    rules: {
      fence?: (tokens: any[], idx: number, ...rest: any[]) => string
    }
  }
}

/**
 * markdown-it doesn't apply the attributes of the fence token (set by plugins
 * like markdown-it-attrs) to a highlighted block, and the highlight function
 * doesn't get the token. Returns a getter for the fence being rendered.
 */
export function trackFenceToken(markdownit: FenceRenderer): () => FenceToken | undefined {
  let fenceToken: FenceToken | undefined
  const renderFence = markdownit.renderer.rules.fence
  if (!renderFence)
    return () => undefined
  markdownit.renderer.rules.fence = function (this: any, tokens, idx, ...rest) {
    const prev = fenceToken
    fenceToken = tokens[idx]
    try {
      return renderFence.call(this, tokens, idx, ...rest)
    }
    finally {
      fenceToken = prev
    }
  }
  return () => fenceToken
}

/**
 * Sets the `language-*` class and the fence token's attributes on `<code>`,
 * where markdown-it puts them for a block it renders itself.
 */
export function blockClassTransformer(lang: string, token: FenceToken | undefined): ShikiTransformer {
  const attrs = token?.attrs || []
  return {
    name: '@shikijs/markdown-it:block-class',
    code(node) {
      const classes = attrs
        .filter(([name, value]) => name === 'class' && value)
        .map(([, value]) => value)
      node.properties.class = [...classes, `language-${lang}`].join(' ')
      for (const [name, value] of attrs) {
        if (name !== 'class')
          node.properties[name] = value
      }
    },
  }
}
