import type {
  BuiltinLanguage,
  BuiltinTheme,
  CodeOptionsMeta,
  CodeOptionsThemes,
  LanguageInput,
  TransformerOptions,
  TransformerOptionsAsync,
} from 'shiki'

export interface MarkdownExitLike {
  options: {
    highlight?: ((str: string, lang: string, attrs: string, env: any) => string | Promise<string>) | null
  }
}

export interface MarkdownExitShikiExtraOptions {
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
   * markdown-exit's highlight function will add a trailing newline to the code.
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

export type MarkdownExitShikiSetupOptions
  = & CodeOptionsThemes<BuiltinTheme>
    & TransformerOptions
    & CodeOptionsMeta
    & MarkdownExitShikiExtraOptions

export type MarkdownExitShikiSetupOptionsAsync
  = & CodeOptionsThemes<BuiltinTheme>
    & TransformerOptionsAsync
    & CodeOptionsMeta
    & MarkdownExitShikiExtraOptions
