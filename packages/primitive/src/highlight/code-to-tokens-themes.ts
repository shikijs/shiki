import type {
  CodeToTokensWithThemesOptions,
  ShikiPrimitive,
  ThemedToken,
  ThemedTokenWithVariants,
} from '@shikijs/types'
import { getLastGrammarStateFromMap, GrammarState, setLastGrammarStateToMap } from '../textmate/grammar-state'
import { codeToTokensBase } from './code-to-tokens-base'
import { tokenizeWithThemesMerged } from './tokenize-themes'

/**
 * Get tokens with multiple themes
 */
export function codeToTokensWithThemes(
  primitive: ShikiPrimitive,
  code: string,
  options: CodeToTokensWithThemesOptions,
  codeToTokensBaseFn: typeof codeToTokensBase = codeToTokensBase,
): ThemedTokenWithVariants[][] {
  const themes = Object
    .entries(options.themes)
    .filter(i => i[1])
    .map(i => ({ color: i[0], theme: i[1]! }))

  // Scan the code once for all themes and emit aligned merged tokens directly when possible
  if (themes.length > 1) {
    const merged = tokenizeWithThemesMerged(primitive, code, themes, options)
    if (merged) {
      setLastGrammarStateToMap(merged.tokens, merged.state)
      return merged.tokens
    }
  }

  const themedTokens = themes.map((t) => {
    const tokens = codeToTokensBaseFn(primitive, code, {
      ...options,
      theme: t.theme,
    })
    const state = getLastGrammarStateFromMap(tokens)
    const theme = typeof t.theme === 'string'
      ? t.theme
      : t.theme.name
    return {
      tokens,
      state,
      theme,
    }
  })

  const tokens = alignThemesTokenization(
    ...themedTokens.map(i => i.tokens),
  )

  const includeExplanation = 'includeExplanation' in options && options.includeExplanation
  const themeCount = themes.length
  const themeColors = themes.map(t => t.color)
  const firstTokens = tokens[0]
  const lineCount = firstTokens.length
  const mergedTokens: ThemedTokenWithVariants[][] = []

  for (let lineIdx = 0; lineIdx < lineCount; lineIdx++) {
    const line = firstTokens[lineIdx]
    const tokLen = line.length
    const mergedLine: ThemedTokenWithVariants[] = []

    for (let tokenIdx = 0; tokenIdx < tokLen; tokenIdx++) {
      const _token = line[tokenIdx]
      const variants: Record<string, any> = {}

      for (let themeIdx = 0; themeIdx < themeCount; themeIdx++) {
        const {
          content: _,
          explanation: __,
          offset: ___,
          ...styles
        } = tokens[themeIdx][lineIdx][tokenIdx]
        variants[themeColors[themeIdx]] = styles
      }

      const mergedToken: ThemedTokenWithVariants = {
        content: _token.content,
        variants,
        offset: _token.offset,
      }

      if (includeExplanation) {
        mergedToken.explanation = _token.explanation
      }

      mergedLine[tokenIdx] = mergedToken
    }

    mergedTokens[lineIdx] = mergedLine
  }

  const mergedGrammarState = themedTokens[0].state
    ? new GrammarState(
        Object.fromEntries(themedTokens.map(s => [
          s.theme,
          s.state?.getInternalStack(s.theme),
        ])),
        themedTokens[0].state.lang,
      )
    : undefined
  if (mergedGrammarState)
    setLastGrammarStateToMap(mergedTokens, mergedGrammarState)

  return mergedTokens
}

/**
 * Break tokens from multiple themes into same tokenization.
 *
 * For example, given two themes that tokenize `console.log("hello")` as:
 *
 * - `console . log (" hello ")` (6 tokens)
 * - `console .log ( "hello" )` (5 tokens)
 *
 * This function will return:
 *
 * - `console . log ( " hello " )` (8 tokens)
 * - `console . log ( " hello " )` (8 tokens)
 */
export function alignThemesTokenization(...themes: ThemedToken[][][]): ThemedToken[][][] {
  const count = themes.length
  const lineCount = themes[0].length
  const outThemes: ThemedToken[][][] = []
  for (let n = 0; n < count; n++)
    outThemes[n] = []
  const indexes = new Int32Array(count)
  const current: (ThemedToken | undefined)[] = []

  for (let i = 0; i < lineCount; i++) {
    let hasAll = true
    for (let n = 0; n < count; n++) {
      const outLine: ThemedToken[] = []
      outThemes[n][i] = outLine
      indexes[n] = 0
      const first = themes[n][i][0]
      current[n] = first
      if (!first)
        hasAll = false
    }

    while (hasAll) {
      let minLength = current[0]!.content.length
      for (let n = 1; n < count; n++) {
        const len = current[n]!.content.length
        if (len < minLength)
          minLength = len
      }

      for (let n = 0; n < count; n++) {
        const token = current[n]!
        if (token.content.length === minLength) {
          outThemes[n][i].push(token)
          const nextIdx = ++indexes[n]
          const nextTok = themes[n][i][nextIdx]
          current[n] = nextTok
          if (!nextTok)
            hasAll = false
        }
        else {
          outThemes[n][i].push({
            ...token,
            content: token.content.slice(0, minLength),
          })
          current[n] = {
            ...token,
            content: token.content.slice(minLength),
            offset: token.offset + minLength,
          }
        }
      }
    }
  }

  return outThemes
}
