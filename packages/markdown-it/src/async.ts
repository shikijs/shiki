import type { MarkdownItAsync } from 'markdown-it-async'
import type { CodeToHastOptions, CodeToHastOptionsAsync, ShikiTransformer } from 'shiki'
import type { MarkdownItShikiSetupOptions, MarkdownItShikiSetupOptionsAsync } from './common'
import { blockClassTransformer, trackFenceToken } from './common'

export type {
  MarkdownItShikiExtraOptions,
  MarkdownItShikiSetupOptions,
  MarkdownItShikiSetupOptionsAsync,
} from './common'

export function setupMarkdownWithCodeToHtml(
  markdownit: MarkdownItAsync,
  codeToHtml: (code: string, options: CodeToHastOptionsAsync<any, any>) => Promise<string>,
  options: MarkdownItShikiSetupOptionsAsync,
): void
export function setupMarkdownWithCodeToHtml(
  markdownit: MarkdownItAsync,
  codeToHtml: (code: string, options: CodeToHastOptions<any, any>) => Promise<string>,
  options: MarkdownItShikiSetupOptions,
): void
export function setupMarkdownWithCodeToHtml(
  markdownit: MarkdownItAsync,
  codeToHtml: (code: string, options: any) => Promise<string>,
  options: MarkdownItShikiSetupOptionsAsync,
): void {
  const {
    parseMetaString,
    trimEndingNewline = true,
    defaultLanguage = 'text',
  } = options

  const getFenceToken = trackFenceToken(markdownit)

  markdownit.options.highlight = async (code, lang = 'text', attrs) => {
    if (lang === '') {
      lang = defaultLanguage as string
    }
    const meta = parseMetaString?.(attrs, code, lang) || {}
    const codeOptions: CodeToHastOptionsAsync = {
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

    return await codeToHtml(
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

/**
 * Create a markdown-it-async plugin from a codeToHtml function.
 *
 * This plugin requires to be installed against a markdown-it-async instance.
 */
export function fromAsyncCodeToHtml(
  codeToHtml: (code: string, options: CodeToHastOptionsAsync<any, any>) => Promise<string>,
  options: MarkdownItShikiSetupOptionsAsync,
): (markdownit: MarkdownItAsync) => Promise<void>
export function fromAsyncCodeToHtml(
  codeToHtml: (code: string, options: CodeToHastOptions<any, any>) => Promise<string>,
  options: MarkdownItShikiSetupOptions,
): (markdownit: MarkdownItAsync) => Promise<void>
export function fromAsyncCodeToHtml(
  codeToHtml: (code: string, options: any) => Promise<string>,
  options: MarkdownItShikiSetupOptionsAsync,
) {
  return async function (markdownit: MarkdownItAsync) {
    return setupMarkdownWithCodeToHtml(markdownit, codeToHtml, options)
  }
}
