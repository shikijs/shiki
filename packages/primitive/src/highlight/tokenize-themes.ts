import type {
  CodeToTokensWithThemesOptions,
  ShikiPrimitive,
  ThemedTokenExplanation,
  ThemedTokenWithVariants,
  ThemeRegistrationAny,
  TokenStyles,
} from '@shikijs/types'
import type { FontStyle, IToken, StateStack, StateStackImpl } from '@shikijs/vscode-textmate'
import { EncodedTokenMetadata, INITIAL } from '@shikijs/vscode-textmate'
import { getGrammarStack, GrammarState } from '../textmate/grammar-state'
import { applyColorReplacements, isNoneTheme, isPlainLang, resolveColorReplacements, splitLines } from '../utils'
import { createScopesExplainer } from './code-to-tokens-base'

/**
 * The parts of vscode-textmate's `Grammar` we need. They exist on every grammar at runtime,
 * but `IGrammar` does not expose them.
 */
interface GrammarInternals {
  name: string
  _tokenTypeMatchers: unknown[]
  _basicScopeAttributesProvider: { getDefaultAttributes: () => { languageId: number } }
  balancedBracketSelectors: { matchesAlways: boolean, matchesNever: boolean, match: (scopes: string[]) => boolean } | null
  getMetadataForScope: (scope: string) => { languageId: number, tokenType: number }
  themeProvider: {
    getDefaults: () => { fontStyle: number, foregroundId: number, backgroundId: number }
    themeMatch: (scopePath: any) => { fontStyle: number, foregroundId: number, backgroundId: number } | null
  }
  tokenizeLine: (line: string, prevState: StateStack, timeLimit?: number) => { tokens: IToken[], ruleStack: StateStack }
}

/**
 * A node of the scope trie. `parent` and `scopeName` make it usable as the scope path
 * that `Theme.match()` reads.
 */
interface ScopeNode {
  parent: ScopeNode | null
  scopeName: string
  children?: Map<string, ScopeNode>
  /** Token attributes of this scope path, per theme index */
  attributes: number[]
}

const NOT_SET_TOKEN_TYPE = 8
const MAX_LINE_LENGTH = 500
const MAX_STACK_DEPTH = 200
const MAX_SCOPE_NODES = 10_000
const MAX_SCOPES_PER_CHAR = 16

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

export interface MergedThemesResult {
  tokens: ThemedTokenWithVariants[][]
  state: GrammarState
}

/**
 * Tokenize `code` for several themes with a single grammar scan and emit aligned
 * `ThemedTokenWithVariants[][]` in a single pass.
 *
 * Scanning does not depend on the theme, only the attributes of each scope do. So we scan once
 * with `tokenizeLine`, which keeps the scope names of each token, and compute the attributes of
 * each scope path per theme the same way vscode-textmate's `AttributedScopeStack` does while
 * scanning. Adjacent tokens are merged iff they have equal attributes across all themes, which
 * matches tokenizing per theme and running `alignThemesTokenization`.
 *
 * Returns `undefined` when the per-theme path must be used instead.
 */
export function tokenizeWithThemesMerged(
  primitive: ShikiPrimitive,
  code: string,
  themes: Array<{ color: string, theme: ThemeRegistrationAny | string }>,
  options: CodeToTokensWithThemesOptions,
): MergedThemesResult | undefined {
  const { includeExplanation = false } = options
  const lang = primitive.resolveLangAlias(options.lang || 'text')
  if (isPlainLang(lang) || lang === 'ansi' || themes.some(t => isNoneTheme(t.theme)) || includeExplanation === 'tokenType')
    return

  // Same order as `codeToTokensBase`, so the same error is thrown first
  const firstTheme = primitive.setTheme(themes[0].theme).theme
  const grammar = primitive.getLanguage(options.lang || 'text') as unknown as GrammarInternals
  // Token type overrides are not set by Shiki; keep the per-theme path if a grammar has them.
  if (grammar._tokenTypeMatchers.length > 0)
    return

  if (options.grammarState) {
    // Let the per-theme path throw its usual errors
    if (options.grammarState.lang !== grammar.name || !themes.every(t => options.grammarState!.themes.includes(primitive.getTheme(t.theme).name)))
      return
  }

  const {
    tokenizeMaxLineLength = 0,
    tokenizeTimeLimit = 500,
  } = options

  // Each token keeps its scope path as a node of this trie, shared by all themes
  const roots = new Map<string, ScopeNode>()
  let nodeCount = 0
  const childOf = (parent: ScopeNode | null, scopeName: string): ScopeNode => {
    const siblings = parent
      ? (parent.children ??= new Map())
      : roots
    let node = siblings.get(scopeName)
    if (!node) {
      node = { parent, scopeName, attributes: [] }
      siblings.set(scopeName, node)
      nodeCount += 1
    }
    return node
  }
  const brackets = grammar.balancedBracketSelectors
  const matchBrackets = !!brackets && !brackets.matchesAlways && !brackets.matchesNever
  const bracketsAlways = !!brackets?.matchesAlways

  // `tokenizeLine` returns the full scope list of every token, so its cost grows with tokens
  // times nesting depth. Keep the per-theme path for long lines, deep stacks, and inputs with
  // many scopes per character (real code has about 3) or many distinct scope paths (real code
  // has a few hundred).
  const skipLine = (line: string): boolean => line === '' || (tokenizeMaxLineLength > 0 && line.length >= tokenizeMaxLineLength)
  const lines = splitLines(code)
  const contextLines = options.grammarState || options.grammarContextCode == null
    ? []
    : splitLines(options.grammarContextCode)
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i][0]
    if (!skipLine(l) && l.length > MAX_LINE_LENGTH)
      return
  }
  for (let i = 0; i < contextLines.length; i++) {
    const l = contextLines[i][0]
    if (!skipLine(l) && l.length > MAX_LINE_LENGTH)
      return
  }

  let scopeBudget = MAX_SCOPE_NODES + MAX_SCOPES_PER_CHAR * (code.length + (contextLines.length ? options.grammarContextCode!.length : 0))
  const scan = (scanLines: [string, number][], stack: StateStack): { tokens: (ScannedToken[] | undefined)[], stack: StateStack } | undefined => {
    const lineCount = scanLines.length
    const tokens: (ScannedToken[] | undefined)[] = []
    for (let li = 0; li < lineCount; li++) {
      const line = scanLines[li][0]
      if (skipLine(line)) {
        tokens[li] = undefined
        continue
      }
      if (stack.depth > MAX_STACK_DEPTH || nodeCount > MAX_SCOPE_NODES || scopeBudget < 0)
        return
      const result = grammar.tokenizeLine(line, stack, tokenizeTimeLimit)
      const rawTokens = result.tokens
      const rawLen = rawTokens.length
      const scannedLine: ScannedToken[] = []
      for (let ti = 0; ti < rawLen; ti++) {
        const token = rawTokens[ti]
        const scopes = token.scopes
        scopeBudget -= scopes.length
        let node: ScopeNode | null = null
        for (let si = 0; si < scopes.length; si++)
          node = childOf(node, scopes[si])
        scannedLine[ti] = {
          startIndex: token.startIndex,
          node,
          brackets: matchBrackets && brackets!.match(scopes),
          scopes: includeExplanation
            ? scopes
            : undefined,
        }
      }
      tokens[li] = scannedLine
      stack = result.ruleStack
    }
    return { tokens, stack }
  }

  // Scan with the first theme active, as its attributes end up in the returned stack
  const initialStack = options.grammarState
    ? getGrammarStack(options.grammarState, firstTheme.name) ?? INITIAL
    : options.grammarContextCode != null
      ? scan(contextLines, INITIAL)?.stack
      : INITIAL
  if (!initialStack)
    return
  const result = scan(lines, initialStack)
  if (!result)
    return
  const { tokens: scanned, stack } = result

  const themeCount = themes.length
  const themeColorKeys: string[] = []
  const themeNames: string[] = []
  const resolvedColorMaps: string[][] = []
  const themeStacks: Record<string, StateStack> = {}
  const rootAttributesPerTheme: number[] = []

  // Pre-compute attributes for every visited ScopeNode across all themes
  // and build restacked GrammarStates per theme.
  const defaultLangId = grammar._basicScopeAttributesProvider.getDefaultAttributes().languageId

  const allNodes: ScopeNode[] = []
  const collectNodes = (map: Map<string, ScopeNode>): void => {
    for (const node of map.values()) {
      allNodes.push(node)
      if (node.children)
        collectNodes(node.children)
    }
  }
  collectNodes(roots)

  for (let themeIndex = 0; themeIndex < themeCount; themeIndex++) {
    const themeEntry = themes[themeIndex]
    const themeInput = themeEntry.theme
    themeColorKeys[themeIndex] = themeEntry.color
    const { theme, colorMap } = primitive.setTheme(themeInput)
    themeNames[themeIndex] = typeof themeInput === 'string'
      ? themeInput
      : theme.name
    const colorReplacements = resolveColorReplacements(theme, options)
    resolvedColorMaps[themeIndex] = buildResolvedColorMap(colorMap, colorReplacements)

    const provider = grammar.themeProvider
    const defaults = provider.getDefaults()
    const rootAttributes = EncodedTokenMetadata.set(
      0,
      defaultLangId,
      NOT_SET_TOKEN_TYPE,
      null,
      defaults.fontStyle,
      defaults.foregroundId,
      defaults.backgroundId,
    )
    rootAttributesPerTheme[themeIndex] = rootAttributes

    const attributesOf = (node: ScopeNode | null): number => {
      const pending: ScopeNode[] = []
      while (node && node.attributes[themeIndex] === undefined) {
        pending.push(node)
        node = node.parent
      }
      let attributes = node ? node.attributes[themeIndex] : rootAttributes
      for (let i = pending.length - 1; i >= 0; i--) {
        const cur = pending[i]
        const basic = grammar.getMetadataForScope(cur.scopeName)
        const style = provider.themeMatch(cur)
        attributes = EncodedTokenMetadata.set(
          attributes,
          basic.languageId,
          basic.tokenType,
          null,
          style
            ? style.fontStyle
            : -1,
          style ? style.foregroundId : 0,
          style ? style.backgroundId : 0,
        )
        cur.attributes[themeIndex] = attributes
      }
      return attributes
    }

    for (let ni = 0; ni < allNodes.length; ni++)
      attributesOf(allNodes[ni])

    const themeStack = themeIndex === 0
      ? stack
      : restack(stack as StateStackImpl, childOf, attributesOf)
    themeStacks[themeNames[themeIndex]] = themeStack
  }

  // Explanations come from the first theme only. Tokens split because of another theme share
  // the explanation of the whole first-theme token.
  const explainScopes = includeExplanation
    ? createScopesExplainer(firstTheme, includeExplanation)
    : undefined

  // Emit aligned `ThemedTokenWithVariants[][]` in a single pass!
  const lineCount = lines.length
  const mergedTokens: ThemedTokenWithVariants[][] = []
  const curMeta = new Int32Array(themeCount)
  const nextMeta = new Int32Array(themeCount)

  // Pre-build the empty-style variants object for skipped long lines
  const makeSkippedVariants = (): Record<string, TokenStyles> => {
    const v: Record<string, TokenStyles> = {}
    for (let t = 0; t < themeCount; t++)
      v[themeColorKeys[t]] = { color: '', fontStyle: 0 }
    return v
  }

  for (let i = 0; i < lineCount; i++) {
    const lineEntry = lines[i]
    const line = lineEntry[0]
    const lineOffset = lineEntry[1]
    const lineTokens = scanned[i]

    if (!lineTokens) {
      mergedTokens[i] = line === ''
        ? []
        : [
            {
              content: line,
              offset: lineOffset,
              variants: makeSkippedVariants(),
              ...(explainScopes && { explanation: undefined }),
            },
          ]
      continue
    }

    const lineLen = line.length
    const actual: ThemedTokenWithVariants[] = []
    let start = -1
    let prevNode: ScopeNode | null | undefined
    let prevBrackets = false
    let explanation: ThemedTokenExplanation[] | undefined

    const explain = (index: number): void => {
      const { startIndex, scopes } = lineTokens[index]
      explanation!.push({
        content: line.substring(startIndex, lineTokens[index + 1]?.startIndex ?? lineLen),
        scopes: explainScopes!(scopes!),
      })
    }

    for (let j = 0, tokLen = lineTokens.length; j < tokLen; j++) {
      const tok = lineTokens[j]
      const node = tok.node
      const hasBracket = bracketsAlways || tok.brackets

      // Fast path: identical scope node and bracket flag => identical metadata in every theme
      if (start !== -1 && node === prevNode && hasBracket === prevBrackets) {
        if (explainScopes)
          explain(j)
        continue
      }

      let allSame = start !== -1
      for (let t = 0; t < themeCount; t++) {
        let next = node ? node.attributes[t] : rootAttributesPerTheme[t]
        if (hasBracket)
          next = EncodedTokenMetadata.set(next, 0, NOT_SET_TOKEN_TYPE, true, -1, 0, 0)
        nextMeta[t] = next
        if (allSame && next !== curMeta[t])
          allSame = false
      }

      if (allSame) {
        prevNode = node
        prevBrackets = hasBracket
        if (explainScopes)
          explain(j)
        continue
      }

      if (start !== -1 && start !== tok.startIndex) {
        const variants: Record<string, TokenStyles> = {}
        for (let t = 0; t < themeCount; t++) {
          const meta = curMeta[t]
          variants[themeColorKeys[t]] = {
            color: resolvedColorMaps[t][EncodedTokenMetadata.getForeground(meta)],
            fontStyle: EncodedTokenMetadata.getFontStyle(meta) as FontStyle,
          }
        }
        actual.push({
          content: line.substring(start, tok.startIndex),
          offset: lineOffset + start,
          variants,
        })
        if (explainScopes)
          actual.at(-1)!.explanation = explanation
      }

      if (explainScopes) {
        if (start === -1 || nextMeta[0] !== curMeta[0])
          explanation = []
        explain(j)
      }

      start = tok.startIndex
      prevNode = node
      prevBrackets = hasBracket
      for (let t = 0; t < themeCount; t++)
        curMeta[t] = nextMeta[t]
    }
    if (start !== -1 && start !== lineLen) {
      const variants: Record<string, TokenStyles> = {}
      for (let t = 0; t < themeCount; t++) {
        const meta = curMeta[t]
        variants[themeColorKeys[t]] = {
          color: resolvedColorMaps[t][EncodedTokenMetadata.getForeground(meta)],
          fontStyle: EncodedTokenMetadata.getFontStyle(meta) as FontStyle,
        }
      }
      actual.push({
        content: line.substring(start, lineLen),
        offset: lineOffset + start,
        variants,
      })
      if (explainScopes)
        actual.at(-1)!.explanation = explanation
    }
    mergedTokens[i] = actual
  }

  return {
    tokens: mergedTokens,
    state: new GrammarState(themeStacks, grammar.name),
  }
}

/**
 * Rebuild a stack with the attributes of another theme. The rules and scope names stay the same.
 */
function restack(
  stack: StateStackImpl,
  childOf: (parent: ScopeNode | null, scopeName: string) => ScopeNode,
  attributesOf: (node: ScopeNode | null) => number,
): StateStackImpl {
  // Nothing was tokenized; `INITIAL` is recognized by identity, keep it
  if (stack === INITIAL)
    return stack
  const frames: StateStackImpl[] = []
  for (let s: StateStackImpl | null = stack; s; s = s.parent)
    frames.push(s)

  // `StateStackImpl` is only exported as a type, reach the class through an instance
  const StateStack = stack.constructor as typeof StateStackImpl
  let result: StateStackImpl | null = null
  let parentNode: ScopeNode | null = null
  for (let i = frames.length - 1; i >= 0; i--) {
    const frame = frames[i].toStateStackFrame()
    let node: ScopeNode | null = parentNode
    for (const item of frame.nameScopesList) {
      for (const scopeName of item.scopeNames)
        node = childOf(node, scopeName)
      item.encodedTokenAttributes = attributesOf(node)
    }
    parentNode = node
    for (const item of frame.contentNameScopesList) {
      for (const scopeName of item.scopeNames)
        node = childOf(node, scopeName)
      item.encodedTokenAttributes = attributesOf(node)
    }
    result = StateStack.pushFrame(result, frame)
  }
  return result!
}

interface ScannedToken {
  startIndex: number
  node: ScopeNode | null
  brackets: boolean
  /** Only kept when an explanation is requested */
  scopes: string[] | undefined
}
