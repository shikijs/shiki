import type { Element, ElementContent, Text } from 'hast'
import type { MatchAlgorithm } from './notation-transformer'

const RE_SPLIT_COMMENT = /(\s+\/\/)/
const RE_V1_END_COMMENT_PREFIX = /(?:\/\/|["'#]|;{1,2}|%{1,2}|--)(\s*)$/
const RE_V3_END_COMMENT_PREFIX = /(?:\/\/|#|;{1,2}|%{1,2}|--)(\s*)$/
const RE_LINE_COMMENT_PREFIX = /^(?:\/\/|["'#]|;{1,2}|%{1,2}|--)$/
const RE_MULTI_TOKEN_REGION = /^#(?:end)?region(?:\s|$)/i
const RE_MULTI_TOKEN_HASH_REGION = /^(?:end)?region(?:\s|$)/i

export type ParsedComments = {
  line: Element
  token: Element
  info: [prefix: string, content: string, suffix?: string]
  isLineCommentOnly: boolean
  isJsxStyle: boolean
  // For multi-token comments, store the additional tokens that need to be processed
  additionalTokens?: Element[]
}[]

/**
 * some comment formats have to be located at the end of line
 * hence we can skip matching them for other tokens
 */
const matchers: [re: RegExp, endOfLine: boolean][] = [
  [/^(<!--)(.+)(-->)$/, false],
  [/^(\/\*)(.+)(\*\/)$/, false],
  [/^(\/\/|["'#]|;{1,2}|%{1,2}|--)(.*)$/, true],
  /**
   * for multi-line comments like this
   */
  [/^(\*)(.+)$/, true],
]

/**
 * @param lines line tokens
 * @param jsx enable JSX parsing
 * @param matchAlgorithm matching algorithm
 */
export function parseComments(
  lines: Element[],
  jsx: boolean,
  matchAlgorithm: MatchAlgorithm,
): ParsedComments {
  const out: ParsedComments = []

  for (const line of lines) {
    // We split nested comments
    if (matchAlgorithm === 'v3') {
      const splittedElements = line.children.flatMap((element, idx) => {
        if (element.type !== 'element')
          return element

        const token = element.children[0]
        if (token.type !== 'text')
          return element

        const isLast = idx === line.children.length - 1
        const isComment = matchToken(token.value, isLast)
        if (!isComment)
          return element
        const rawSplits = token.value.split(RE_SPLIT_COMMENT)
        if (rawSplits.length <= 1)
          return element

        let splits: string[] = [rawSplits[0]]
        for (let i = 1; i < rawSplits.length; i += 2) {
          splits.push(rawSplits[i] + (rawSplits[i + 1] || ''))
        }
        splits = splits.filter(Boolean)
        if (splits.length <= 1)
          return element

        return splits.map((split) => {
          return <Element>{
            ...element,
            children: [
              {
                type: 'text',
                value: split,
              },
            ],
          }
        })
      })

      if (splittedElements.length !== line.children.length)
        line.children = splittedElements
    }

    const elements = line.children
    let start = elements.length - 1
    if (matchAlgorithm === 'v1')
      start = 0
    else if (jsx)
      // one step further for JSX as comment is inside curly brackets
      start = elements.length - 2

    for (let i = Math.max(start, 0); i < elements.length; i++) {
      const token = elements[i]
      if (token.type !== 'element')
        continue
      const head = token.children.at(0)
      if (head?.type !== 'text')
        continue

      const isLast = i === elements.length - 1
      let match = matchToken(head.value, isLast)

      // Handle multi-token comments (e.g., rose-pine theme splits "//" or "#" and " [!code --]" or " #region")
      // Check if current token might be the second part of a split comment
      const trimmedHead = head.value.trim()
      const isSplitNotationOrRegion = trimmedHead.startsWith('[!code') || RE_MULTI_TOKEN_REGION.test(trimmedHead)
      const isSplitHashRegion = RE_MULTI_TOKEN_HASH_REGION.test(head.value)
      if (i > 0 && (isSplitNotationOrRegion || (!match && isSplitHashRegion))) {
        // Look back to see if the previous token contains the comment prefix
        const prevToken = elements[i - 1]
        if (prevToken?.type === 'element') {
          const prevHead = prevToken.children.at(0)
          const prevMatchesPrefix = prevHead?.type === 'text' && (
            isSplitHashRegion
              ? prevHead.value.trim() === '#'
              : (prevHead.value.includes('//') || RE_LINE_COMMENT_PREFIX.test(prevHead.value.trim()))
          )
          if (prevMatchesPrefix) {
            const combinedValue = prevHead.value + head.value
            const combinedMatch = matchToken(combinedValue, isLast)
            if (combinedMatch) {
              match = combinedMatch
              out.push({
                info: combinedMatch,
                line,
                token: prevToken, // Use the previous token as the main token
                isLineCommentOnly: elements.length === 2 && prevToken.children.length === 1 && token.children.length === 1,
                isJsxStyle: false,
                additionalTokens: [token], // Current token is the additional one
              })
              continue // Skip normal processing for this token
            }
          }
        }
      }

      if (!match && isLast && i > 0 && head.value.trimEnd().endsWith('-->')) {
        const split = matchSplitHtmlComment(elements, i)
        if (split) {
          out.push({
            info: split.info,
            line,
            token: split.tokens[0],
            isLineCommentOnly: split.start === 0,
            isJsxStyle: false,
            additionalTokens: split.tokens.slice(1),
          })
          continue
        }
      }

      if (!match)
        continue

      const jsxOpeningBrace = jsx
        ? getJsxOpeningBrace(elements, i)
        : undefined
      const isStandaloneJsx = elements.length === 3 && jsxOpeningBrace?.value.trim() === '{'
      out.push({
        info: match,
        line,
        token,
        isLineCommentOnly: token.children.length === 1 && (elements.length === 1 || isStandaloneJsx),
        isJsxStyle: !!jsxOpeningBrace,
      })
    }
  }

  return out
}

function matchSplitHtmlComment(elements: ElementContent[], end: number): {
  start: number
  tokens: Element[]
  info: [prefix: string, content: string, suffix?: string]
} | undefined {
  const tokens: Element[] = []
  const texts: string[] = []

  for (let i = end; i >= 0; i--) {
    const element = elements[i]
    if (element.type !== 'element' || element.children.length !== 1)
      return
    const text = element.children[0]
    if (text.type !== 'text')
      return

    if (i < end && text.value.includes('-->'))
      return

    tokens.unshift(element)
    texts.unshift(text.value)

    if (text.value.trimStart().startsWith('<!--')) {
      if (tokens.length < 2)
        return
      const info = matchToken(texts.join(''), true)
      return info && { start: i, tokens, info }
    }
  }
}

function tokenText(element: ElementContent | undefined): Text | undefined {
  if (element?.type !== 'element')
    return
  const text = element.children[0]
  if (text?.type === 'text')
    return text
}

function getJsxOpeningBrace(elements: ElementContent[], index: number): Text | undefined {
  if (tokenText(elements[index + 1])?.value.trim() !== '}')
    return

  const opening = tokenText(elements[index - 1])
  if (!opening?.value.trimEnd().endsWith('{'))
    return

  if (opening.value.trim() === '{') {
    const previous = tokenText(elements[index - 2])?.value.trim()
    if (previous === '=>')
      return
    if (previous?.endsWith(')') && elements.some(element => tokenText(element)?.value.trim() === 'function'))
      return
    return opening
  }

  if (/[</]>\s*\{\s*$/.test(opening.value))
    return opening
}

export function removeJsxComment(line: Element, token: Element): void {
  const index = line.children.indexOf(token)
  const opening = tokenText(line.children[index - 1])
  if (!opening)
    return
  if (opening.value.trim() === '{') {
    line.children.splice(index - 1, 3)
  }
  else {
    opening.value = opening.value.slice(0, opening.value.lastIndexOf('{')).trimEnd()
    line.children.splice(index, 2)
  }
}

/**
 * @param text text value of comment node
 * @param isLast whether the token is located at the end of line
 */
function matchToken(text: string, isLast: boolean): [prefix: string, content: string, suffix?: string] | undefined {
  // no leading and trailing spaces allowed for matchers
  // we extract the spaces
  let trimmed = text.trimStart()
  const spaceFront = text.length - trimmed.length

  trimmed = trimmed.trimEnd()
  const spaceEnd = text.length - trimmed.length - spaceFront

  for (const [matcher, endOfLine] of matchers) {
    if (endOfLine && !isLast)
      continue

    const result = matcher.exec(trimmed)
    if (!result)
      continue

    return [
      ' '.repeat(spaceFront) + result[1],
      result[2],
      result[3]
        ? result[3] + ' '.repeat(spaceEnd)
        : undefined,
    ]
  }
}

/**
 * Remove empty comment prefixes at line end, e.g. `// `
 *
 * For matchAlgorithm v1
 */
export function v1ClearEndCommentPrefix(text: string): string {
  const match = text.match(RE_V1_END_COMMENT_PREFIX)

  if (match && match[1].trim().length === 0) {
    return text.slice(0, match.index)
  }

  return text
}

/**
 * Remove empty comment prefixes at line end, e.g. `// `
 *
 * For matchAlgorithm v3
 */
export function v3ClearEndCommentPrefix(text: string): string {
  const match = text.match(RE_V3_END_COMMENT_PREFIX)

  if (match && match[1].trim().length === 0) {
    return text.slice(0, match.index).trimEnd()
  }

  return text
}
