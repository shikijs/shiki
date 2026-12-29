import type {
  CodeToTokensBaseOptions,
  Grammar,
  GrammarState,
  ShikiPrimitive,
  ThemedToken,
  ThemedTokenScopeExplanation,
  ThemeRegistrationResolved,
  TokenizeWithThemeOptions,
} from '@shikijs/types'
import type {
  FontStyle,
  IRawThemeSetting,
  StateStack,
} from '@shikijs/vscode-textmate'

import type { Root } from 'hast'
import { ShikiError } from '@shikijs/types'

import { EncodedTokenMetadata, INITIAL } from '@shikijs/vscode-textmate'
import { getGrammarStack, getLastGrammarStateFromMap, GrammarState as GrammarStateImpl, setLastGrammarStateToMap } from '../textmate/grammar-state'
import { applyColorReplacements, isNoneTheme, isPlainLang, resolveColorReplacements, splitLines } from '../utils'

const RE_COMMA = /,/
const RE_SPACE = / /

/**
 * Code to tokens, with a simple theme.
 */
export function codeToTokensBase(
  primitive: ShikiPrimitive,
  code: string,
  options: CodeToTokensBaseOptions = {},
): ThemedToken[][] {
  const {
    theme: themeName = primitive.getLoadedThemes()[0],
  } = options

  const lang = primitive.resolveLangAlias(options.lang || 'text')

  if (isPlainLang(lang) || isNoneTheme(themeName)) {
    return splitLines(code).map(line => [
      { content: line[0], offset: line[1] },
    ])
  }

  const { theme, colorMap } = primitive.setTheme(themeName)

  const _grammar = primitive.getLanguage(options.lang || 'text')

  if (options.grammarState) {
    if (options.grammarState.lang !== _grammar.name) {
      throw new ShikiError(`Grammar state language "${options.grammarState.lang}" does not match highlight language "${_grammar.name}"`)
    }
    if (!options.grammarState.themes.includes(theme.name)) {
      throw new ShikiError(`Grammar state themes "${options.grammarState.themes}" do not contain highlight theme "${theme.name}"`)
    }
  }

  return tokenizeWithTheme(code, _grammar, theme, colorMap, options)
}

export function getLastGrammarState(
  primitive: ShikiPrimitive,
  element: ThemedToken[][] | Root,
): GrammarState | undefined
export function getLastGrammarState(
  primitive: ShikiPrimitive,
  code: string,
  options?: CodeToTokensBaseOptions,
): GrammarState
export function getLastGrammarState(...args: any[]): GrammarState | undefined {
  if (args.length === 2) {
    return getLastGrammarStateFromMap(args[1])
  }

  const [primitive, code, options = {}] = args as [ShikiPrimitive, string, CodeToTokensBaseOptions]
  const {
    lang = 'text',
    theme: themeName = primitive.getLoadedThemes()[0],
  } = options

  if (isPlainLang(lang) || isNoneTheme(themeName))
    throw new ShikiError('Plain language does not have grammar state')
  if (lang === 'ansi')
    throw new ShikiError('ANSI language does not have grammar state')

  const { theme, colorMap } = primitive.setTheme(themeName)

  const _grammar = primitive.getLanguage(lang)

  return new GrammarStateImpl(
    _tokenizeWithTheme(code, _grammar, theme, colorMap, options).stateStack,
    _grammar.name,
    theme.name,
  )
}

/** for explanations */
interface ThemeSettingsSelectors {
  settings: IRawThemeSetting
  selectors: string[][]
}

export function tokenizeWithTheme(
  code: string,
  grammar: Grammar,
  theme: ThemeRegistrationResolved,
  colorMap: string[],
  options: TokenizeWithThemeOptions,
): ThemedToken[][] {
  const result = _tokenizeWithTheme(code, grammar, theme, colorMap, options)

  const grammarState = new GrammarStateImpl(
    result.stateStack,
    grammar.name,
    theme.name,
  )

  setLastGrammarStateToMap(result.tokens, grammarState)

  return result.tokens
}

function buildResolvedColorMap(
  colorMap: string[],
  colorReplacements: Record<string, string | undefined>,
): string[] {
  if (Object.keys(colorReplacements).length === 0)
    return colorMap
  const len = colorMap.length
  const out: string[] = []
  for (let i = 0; i < len; i++)
    out[i] = applyColorReplacements(colorMap[i], colorReplacements)
  return out
}

function _tokenizeWithTheme(
  code: string,
  grammar: Grammar,
  theme: ThemeRegistrationResolved,
  colorMap: string[],
  options: TokenizeWithThemeOptions,
): {
  tokens: ThemedToken[][]
  stateStack: StateStack
} {
  const colorReplacements = resolveColorReplacements(theme, options)
  const resolvedColorMap = buildResolvedColorMap(colorMap, colorReplacements)

  const {
    tokenizeMaxLineLength = 0,
    tokenizeTimeLimit = 500,
    includeExplanation = false,
  } = options

  const lines = splitLines(code)

  let stateStack = options.grammarState
    ? getGrammarStack(options.grammarState, theme.name) ?? INITIAL
    : options.grammarContextCode != null
      ? _tokenizeWithTheme(
        options.grammarContextCode,
        grammar,
        theme,
        colorMap,
        {
          ...options,
          grammarState: undefined,
          grammarContextCode: undefined,
        },
      ).stateStack
      : INITIAL

  const len = lines.length
  const final: ThemedToken[][] = []
  const explainScopes = includeExplanation && includeExplanation !== 'tokenType'
    ? createScopesExplainer(theme, includeExplanation)
    : undefined

  for (let i = 0; i < len; i++) {
    const lineEntry = lines[i]
    const line = lineEntry[0]
    const lineOffset = lineEntry[1]
    if (line === '') {
      final[i] = []
      continue
    }

    // Do not attempt to tokenize if the line length is longer than the `tokenizationMaxLineLength`
    if (tokenizeMaxLineLength > 0 && line.length >= tokenizeMaxLineLength) {
      final[i] = [
        {
          content: line,
          offset: lineOffset,
          color: '',
          fontStyle: 0,
        },
      ]
      continue
    }

    let tokensWithScopes
    let tokensWithScopesIndex = 0

    if (explainScopes) {
      const resultWithScopes = grammar.tokenizeLine(line, stateStack, tokenizeTimeLimit)
      tokensWithScopes = resultWithScopes.tokens
    }

    const result = grammar.tokenizeLine2(line, stateStack, tokenizeTimeLimit)
    const rawTokens = result.tokens
    const tokensLength = rawTokens.length >>> 1
    const actual: ThemedToken[] = []
    const lineLen = line.length

    for (let j = 0; j < tokensLength; j++) {
      const idx2 = j << 1
      const startIndex = rawTokens[idx2]
      const nextStartIndex = j + 1 < tokensLength
        ? rawTokens[idx2 + 2]
        : lineLen
      if (startIndex === nextStartIndex)
        continue

      const metadata = rawTokens[idx2 + 1]
      const color = resolvedColorMap[EncodedTokenMetadata.getForeground(metadata)]
      const fontStyle: FontStyle = EncodedTokenMetadata.getFontStyle(metadata)

      const token: ThemedToken = {
        content: line.substring(startIndex, nextStartIndex),
        offset: lineOffset + startIndex,
        color,
        fontStyle,
      }

      if (includeExplanation === 'tokenType') {
        token.type = EncodedTokenMetadata.getTokenType(metadata)
      }
      else if (explainScopes) {
        token.explanation = []
        let offset = 0
        while (startIndex + offset < nextStartIndex) {
          const tokenWithScopes = tokensWithScopes![tokensWithScopesIndex]

          const tokenWithScopesText = line.substring(
            tokenWithScopes.startIndex,
            tokenWithScopes.endIndex,
          )
          offset += tokenWithScopesText.length
          token.explanation.push({
            content: tokenWithScopesText,
            scopes: explainScopes(tokenWithScopes.scopes),
          })

          tokensWithScopesIndex += 1
        }
      }

      actual.push(token)
    }
    final[i] = actual
    stateStack = result.ruleStack
  }

  return {
    tokens: final,
    stateStack,
  }
}

/**
 * Create a function that explains the scopes of a token, with the matching settings of `theme`
 * unless only the scope names are requested.
 */
export function createScopesExplainer(
  theme: ThemeRegistrationResolved,
  includeExplanation: true | 'scopeName',
): (scopes: string[]) => ThemedTokenScopeExplanation[] {
  if (includeExplanation === 'scopeName')
    return explainThemeScopesNameOnly

  const themeSettingsSelectors: ThemeSettingsSelectors[] = []
  for (const setting of theme.settings) {
    let selectors: string[]
    switch (typeof setting.scope) {
      case 'string':
        selectors = setting.scope.split(RE_COMMA).map(scope => scope.trim())
        break
      case 'object':
        selectors = setting.scope
        break
      default:
        continue
    }

    themeSettingsSelectors.push({
      settings: setting,
      selectors: selectors.map(selector => selector.split(RE_SPACE)),
    })
  }
  return scopes => explainThemeScopesFull(themeSettingsSelectors, scopes)
}

function explainThemeScopesNameOnly(
  scopes: string[],
): ThemedTokenScopeExplanation[] {
  return scopes.map(scope => ({ scopeName: scope }))
}

function explainThemeScopesFull(
  themeSelectors: ThemeSettingsSelectors[],
  scopes: string[],
): ThemedTokenScopeExplanation[] {
  const result: ThemedTokenScopeExplanation[] = []
  for (let i = 0, len = scopes.length; i < len; i++) {
    const scope = scopes[i]
    result[i] = {
      scopeName: scope,
      themeMatches: explainThemeScope(themeSelectors, scope, scopes.slice(0, i)),
    }
  }
  return result
}

function matchesOne(selector: string, scope: string): boolean {
  return selector === scope
    || (scope.substring(0, selector.length) === selector && scope[selector.length] === '.')
}

function matches(
  selectors: string[],
  scope: string,
  parentScopes: string[],
): boolean {
  if (!matchesOne(selectors.at(-1)!, scope))
    return false

  let selectorParentIndex = selectors.length - 2
  let parentIndex = parentScopes.length - 1
  while (selectorParentIndex >= 0 && parentIndex >= 0) {
    if (matchesOne(selectors[selectorParentIndex], parentScopes[parentIndex]))
      selectorParentIndex -= 1
    parentIndex -= 1
  }

  if (selectorParentIndex === -1)
    return true

  return false
}

function explainThemeScope(
  themeSettingsSelectors: ThemeSettingsSelectors[],
  scope: string,
  parentScopes: string[],
): IRawThemeSetting[] {
  const result: IRawThemeSetting[] = []
  for (const { selectors, settings } of themeSettingsSelectors) {
    for (const selectorPieces of selectors) {
      if (matches(selectorPieces, scope, parentScopes)) {
        result.push(settings)
        break // continue to the next theme settings
      }
    }
  }
  return result
}
