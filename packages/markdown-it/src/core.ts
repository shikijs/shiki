import type { MarkdownIt } from 'markdown-it'
import type {
  CodeToHastOptions,
  HighlighterGeneric,
  ShikiTransformer,
} from 'shiki'
import type { MarkdownItShikiSetupOptions } from './common'
import { isSpecialLang } from 'shiki/core'
import { blockClassTransformer, trackFenceToken } from './common'

export type { MarkdownItShikiExtraOptions, MarkdownItShikiSetupOptions } from './common'

export function setupMarkdownIt(
  markdownit: MarkdownIt,
  highlighter: HighlighterGeneric<any, any>,
  options: MarkdownItShikiSetupOptions,
): void {
  const {
    parseMetaString,
    trimEndingNewline = true,
    defaultLanguage = 'text',
    fallbackLanguage,
  } = options

  const getFenceToken = trackFenceToken(markdownit)

  markdownit.options.highlight = (code, lang = 'text', attrs) => {
    if (lang === '') {
      lang = defaultLanguage as string
    }
    if (fallbackLanguage) {
      const resolvedLang = highlighter.resolveLangAlias(lang)
      if (!isSpecialLang(resolvedLang) && !highlighter.getLoadedLanguages().includes(resolvedLang))
        lang = fallbackLanguage as string
    }
    const meta = parseMetaString?.(attrs, code, lang) || {}
    const codeOptions: CodeToHastOptions = {
      ...options,
      lang,
      meta: {
        ...options.meta,
        ...meta,
        __raw: attrs,
      },
    }

    const builtInTransformer: ShikiTransformer[] = []

    builtInTransformer.push(blockClassTransformer(lang, getFenceToken()))

    if (trimEndingNewline) {
      if (code.endsWith('\n'))
        code = code.slice(0, -1)
    }

    return highlighter.codeToHtml(
      code,
      {
        ...codeOptions,
        transformers: [
          ...builtInTransformer,
          ...codeOptions.transformers || [],
        ],
      },
    )
  }
}

export function fromHighlighter(
  highlighter: HighlighterGeneric<any, any>,
  options: MarkdownItShikiSetupOptions,
) {
  return function (markdownit: MarkdownIt) {
    setupMarkdownIt(markdownit, highlighter, options)
  }
}
