import type { BundledLanguage, BundledTheme } from 'shiki'
import type { CodeToANSIOptions } from './tokens-to-ansi'
import { codeToTokensBase, getSingletonHighlighter } from 'shiki'
import { tokensToANSI } from './tokens-to-ansi'

export { codeToANSIFromHighlighter } from './core'
export type { ANSIColorLevel, CodeToANSIOptions } from './tokens-to-ansi'

/**
 * Converts code to a string containing ANSI escape codes.
 *
 * The color level is explicit and does not depend on the current environment,
 * as the result is not necessarily printed to the terminal that runs this
 * code. Pass {@link CodeToANSIOptions.colorLevel} to target a different level.
 */
export async function codeToANSI(code: string, lang: BundledLanguage, theme: BundledTheme, options: CodeToANSIOptions = {}): Promise<string> {
  const lines = await codeToTokensBase(code, {
    lang,
    theme,
  })

  const highlight = await getSingletonHighlighter()

  return tokensToANSI(lines, highlight.getTheme(theme), options)
}
