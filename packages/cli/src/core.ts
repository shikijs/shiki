import type { HighlighterGeneric, ResolveBundleKey, SpecialLanguage } from 'shiki'
import type { CodeToANSIOptions } from './tokens-to-ansi'
import { tokensToANSI } from './tokens-to-ansi'

export type { ANSIColorLevel, CodeToANSIOptions } from './tokens-to-ansi'

/**
 * Converts code to a string containing ANSI escape codes, using the given
 * highlighter instead of the singleton one.
 *
 * The language and theme must already be loaded in the highlighter.
 */
export function codeToANSIFromHighlighter<L extends string, T extends string>(
  highlighter: HighlighterGeneric<L, T>,
  code: string,
  lang: ResolveBundleKey<L> | SpecialLanguage,
  theme: ResolveBundleKey<T>,
  options: CodeToANSIOptions = {},
): string {
  const lines = highlighter.codeToTokensBase(code, {
    lang,
    theme,
  })

  return tokensToANSI(lines, highlighter.getTheme(theme), options)
}
