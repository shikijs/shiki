import type { CodeToHastOptions } from '@shikijs/types'
import type { Element, ElementContent } from 'hast'
import type { MatchAlgorithm } from './notation-transformer'
import { isNoneTheme, isSpecialLang } from '@shikijs/core'

const RE_SPLIT_COMMENT = /(\s+\/\/)/
const RE_V1_END_COMMENT_PREFIX = /(?:\/\/|["'#]|;{1,2}|%{1,2}|--)(\s*)$/
const RE_V3_END_COMMENT_PREFIX = /(?:\/\/|#|;{1,2}|%{1,2}|--)(\s*)$/
const RE_LINE_COMMENT_PREFIX = /^(?:\/\/|["'#]|;{1,2}|%{1,2}|--)$/
const RE_MULTI_TOKEN_REGION = /^#(?:end)?region(?:\s|$)/i
const RE_MULTI_TOKEN_HASH_REGION = /^(?:end)?region(?:\s|$)/i
const RE_PLAIN_NOTATION = /\[!code\b(?:\\.|[^\]])*\]/gi
const RE_PLAIN_COMMENT_PREFIX = /(\/\/|#|;{1,2}|%{1,2}|--)\s*$/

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

export interface ParseCommentsOptions {
  /**
   * Parse notations from untokenized plain text lines (such as `txt`, `text`,
   * `plaintext`, `plain`, `ansi`, or `theme: 'none'`), where comment tokens are
   * not separated by a TextMate grammar.
   */
  plain?: boolean
}

/**
 * Check whether the highlighting options bypass TextMate comment tokenization.
 */
export function isPlainTextOptions(options: CodeToHastOptions): boolean {
  if (isSpecialLang(options.lang))
    return true
  if ('theme' in options && isNoneTheme(options.theme))
    return true
  if ('themes' in options && options.themes) {
    const themes = Object.values(options.themes).filter(Boolean)
    if (themes.length > 0 && themes.every(theme => isNoneTheme(theme)))
      return true
  }
  return false
}

/**
 * @param lines line tokens
 * @param jsx enable JSX parsing
 * @param matchAlgorithm matching algorithm
 * @param options extra parsing options
 */
export function parseComments(
  lines: Element[],
  jsx: boolean,
  matchAlgorithm: MatchAlgorithm,
  options: ParseCommentsOptions = {},
): ParsedComments {
  if (options.plain)
    return parsePlainComments(lines)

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
      let additionalTokens: Element[] | undefined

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

      if (jsx && !isLast && i !== 0) {
        const isJsxStyle = isValue(elements[i - 1], '{') && isValue(elements[i + 1], '}')
        out.push({
          info: match,
          line,
          token,
          isLineCommentOnly: elements.length === 3 && token.children.length === 1,
          isJsxStyle,
          additionalTokens,
        })
      }
      else {
        out.push({
          info: match,
          line,
          token,
          isLineCommentOnly: elements.length === 1 && token.children.length === 1,
          isJsxStyle: false,
          additionalTokens,
        })
      }
    }
  }

  return out
}

/**
 * Parse notations from untokenized lines (plain text, `ansi`, or `theme: 'none'`).
 *
 * Notations must sit at the end of the line (either inside a trailing block comment,
 * preceded by a line comment prefix, or bare without a prefix) so literal notation
 * text in the middle of a line is left untouched.
 */
function parsePlainComments(lines: Element[]): ParsedComments {
  const out: ParsedComments = []

  for (const line of lines) {
    const tokens = line.children.filter((i): i is Element => i.type === 'element')
    if (!tokens.length)
      continue

    let index = tokens.length - 1
    while (index >= 0 && isWhitespaceToken(tokens[index]))
      index--
    if (index < 0)
      continue

    const token = tokens[index]
    const head = token.children[0]
    if (head?.type !== 'text' || token.children.length !== 1)
      continue

    const text = head.value
    const block = matchPlainBlockComment(text)
    let regionStart: number
    let prefix: { index: number, value: string } | undefined

    if (block) {
      regionStart = block.index
    }
    else {
      const run = findPlainNotationRun(text)
      if (!run)
        continue
      const before = text.slice(0, run.start)
      prefix = matchPlainCommentPrefix(before)
      regionStart = prefix ? prefix.index : run.start
    }

    const rawBefore = text.slice(0, regionStart)
    const isLineCommentOnly = rawBefore.trim().length === 0
      && tokens.slice(0, index).every(isWhitespaceToken)

    if (isLineCommentOnly) {
      const info: [prefix: string, content: string, suffix?: string] = block
        ? [rawBefore + block.prefix, block.content, block.suffix]
        : prefix
          ? [
              rawBefore + prefix.value,
              text.slice(prefix.index + prefix.value.length),
            ]
          : [
              rawBefore,
              text.slice(regionStart),
            ]

      out.push({
        info,
        line,
        token,
        isLineCommentOnly: true,
        isJsxStyle: false,
      })
      continue
    }

    const content = rawBefore.trimEnd()
    const sepSpace = rawBefore.slice(content.length)
    const commentText = text.slice(content.length)
    const info: [prefix: string, content: string, suffix?: string] = block
      ? [sepSpace + block.prefix, block.content, block.suffix]
      : prefix
        ? [
            sepSpace + prefix.value,
            text.slice(prefix.index + prefix.value.length),
          ]
        : ['', commentText]

    if (content.length === 0) {
      out.push({
        info,
        line,
        token,
        isLineCommentOnly: false,
        isJsxStyle: false,
      })
      continue
    }

    const commentToken: Element = {
      ...token,
      children: [
        { type: 'text', value: commentText },
      ],
    }

    head.value = content
    line.children.splice(line.children.indexOf(token) + 1, 0, commentToken)
    out.push({
      info,
      line,
      token: commentToken,
      isLineCommentOnly: false,
      isJsxStyle: false,
    })
  }

  return out
}

/**
 * Match a trailing block comment (`/* ... *\/` or `<!-- ... -->`) whose body
 * contains only a notation run.
 */
function matchPlainBlockComment(text: string): {
  index: number
  prefix: string
  content: string
  suffix: string
} | undefined {
  const trimmedEnd = text.trimEnd()
  const trailingSpace = text.slice(trimmedEnd.length)

  let open: string
  let close: string
  if (trimmedEnd.endsWith('-->')) {
    open = '<!--'
    close = '-->'
  }
  else if (trimmedEnd.endsWith('*/')) {
    open = '/*'
    close = '*/'
  }
  else {
    return undefined
  }

  const closeIndex = trimmedEnd.length - close.length
  const openIndex = trimmedEnd.lastIndexOf(open, closeIndex - 1)
  if (openIndex === -1)
    return undefined

  const inner = trimmedEnd.slice(openIndex + open.length, closeIndex)
  if (inner.includes(close))
    return undefined

  const run = findPlainNotationRun(inner)
  if (!run || inner.slice(0, run.start).trim().length > 0)
    return undefined

  return {
    index: openIndex,
    prefix: open,
    content: inner,
    suffix: close + trailingSpace,
  }
}

/**
 * Find the contiguous run of `[!code ...]` notations at the end of a string.
 */
function findPlainNotationRun(text: string): { start: number } | undefined {
  const markers: { start: number, end: number }[] = []

  RE_PLAIN_NOTATION.lastIndex = 0
  let match = RE_PLAIN_NOTATION.exec(text)
  while (match) {
    markers.push({ start: match.index, end: match.index + match[0].length })
    match = RE_PLAIN_NOTATION.exec(text)
  }

  if (markers.length === 0)
    return undefined

  const last = markers[markers.length - 1]
  if (text.slice(last.end).trim().length > 0)
    return undefined

  let start = last.start
  for (let i = markers.length - 2; i >= 0; i--) {
    if (text.slice(markers[i].end, start).trim().length > 0)
      break
    start = markers[i].start
  }

  return { start }
}

/**
 * Match a line-comment prefix immediately preceding a plain-text notation.
 */
function matchPlainCommentPrefix(text: string): { index: number, value: string } | undefined {
  const match = RE_PLAIN_COMMENT_PREFIX.exec(text)
  if (!match)
    return undefined

  if (match.index > 0 && !/\s/.test(text[match.index - 1]))
    return undefined

  return { index: match.index, value: match[1] }
}

function isWhitespaceToken(token: Element): boolean {
  const text = token.children[0]
  return token.children.length === 1
    && text?.type === 'text'
    && text.value.trim().length === 0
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

function isValue(element: ElementContent, value: string): boolean {
  if (element.type !== 'element')
    return false
  const text = element.children[0]
  if (text.type !== 'text')
    return false

  return text.value.trim() === value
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
