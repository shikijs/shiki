import type {
  CodeToHastOptions,
  CodeToHastOptionsAsync,
  HighlighterGeneric,
  ShikiTransformer,
} from 'shiki'
import type { MarkdownExitLike, MarkdownExitShikiSetupOptions, MarkdownExitShikiSetupOptionsAsync } from './common'
import { isSpecialLang } from 'shiki/core'

export type {
  MarkdownExitLike,
  MarkdownExitShikiExtraOptions,
  MarkdownExitShikiSetupOptions,
  MarkdownExitShikiSetupOptionsAsync,
} from './common'

function prepareHighlightArgs<T extends MarkdownExitShikiSetupOptions | MarkdownExitShikiSetupOptionsAsync>(
  highlighter: HighlighterGeneric<any, any>,
  options: T,
  code: string,
  lang: string,
  attrs: string,
): { code: string, codeOptions: CodeToHastOptionsAsync } {
  const {
    parseMetaString,
    trimEndingNewline = true,
    defaultLanguage = 'text',
    fallbackLanguage,
  } = options
  const langs = highlighter.getLoadedLanguages()

  if (lang === '') {
    lang = defaultLanguage as string
  }
  if (fallbackLanguage && !langs.includes(lang) && !isSpecialLang(lang)) {
    lang = fallbackLanguage as string
  }
  const meta = parseMetaString?.(attrs, code, lang) || {}
  const builtInTransformer: ShikiTransformer[] = [
    {
      name: '@shikijs/markdown-exit:block-class',
      code(node) {
        node.properties.class = `language-${lang}`
      },
    },
  ]

  if (trimEndingNewline && code.endsWith('\n'))
    code = code.slice(0, -1)

  return {
    code,
    codeOptions: {
      ...options,
      lang,
      meta: {
        ...options.meta,
        ...meta,
        __raw: attrs,
      },
      transformers: [
        ...builtInTransformer,
        ...options.transformers || [],
      ],
    },
  }
}

export function setupMarkdownExit(
  md: MarkdownExitLike,
  highlighter: HighlighterGeneric<any, any>,
  options: MarkdownExitShikiSetupOptions,
): void {
  md.options.highlight = (code, lang = 'text', attrs, _env) => {
    const prepared = prepareHighlightArgs(highlighter, options, code, lang, attrs)
    return highlighter.codeToHtml(prepared.code, prepared.codeOptions as CodeToHastOptions)
  }
}

export function fromHighlighter(
  highlighter: HighlighterGeneric<any, any>,
  options: MarkdownExitShikiSetupOptions,
) {
  return function (md: MarkdownExitLike) {
    setupMarkdownExit(md, highlighter, options)
  }
}

export function fromHighlighterAsync(
  highlighter: HighlighterGeneric<any, any>,
  options: MarkdownExitShikiSetupOptionsAsync,
) {
  return function (md: MarkdownExitLike) {
    md.options.highlight = async (code, lang = 'text', attrs, _env) => {
      const prepared = prepareHighlightArgs(highlighter, options, code, lang, attrs)
      return await highlighter.codeToHtmlAsync(prepared.code, prepared.codeOptions as CodeToHastOptionsAsync)
    }
  }
}
