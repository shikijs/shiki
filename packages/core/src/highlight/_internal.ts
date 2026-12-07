import type { ThemedToken } from '@shikijs/types'
import { FontStyle } from '@shikijs/vscode-textmate'
import { stringifyTokenStyle } from '../utils'

// eslint-disable-next-line regexp/no-super-linear-backtracking
const RE_LEADING_TRAILING_WHITESPACE = /^(\s*)(.*?)(\s*)$/

export function isWhitespaceOnly(str: string): boolean {
  const len = str.length
  if (len === 0)
    return false
  for (let i = 0; i < len; i++) {
    const c = str.charCodeAt(i)
    // Fast path for ASCII whitespace: space (32), tab (9), LF (10), VT (11), FF (12), CR (13)
    if (c === 32 || (c >= 9 && c <= 13))
      continue
    if (c < 128)
      return false
    // Rare non-ASCII whitespace (NBSP, BOM, Unicode spaces)
    if (
      c === 0x00A0 || c === 0x1680 || (c >= 0x2000 && c <= 0x200A)
      || c === 0x2028 || c === 0x2029 || c === 0x202F || c === 0x205F
      || c === 0x3000 || c === 0xFEFF
    ) {
      continue
    }
    return false
  }
  return true
}

export function getTokenStyleString(token: ThemedToken): string {
  if (token.htmlStyle)
    return stringifyTokenStyle(token.htmlStyle)
  let out = ''
  if (token.color)
    out = `color:${token.color}`
  if (token.bgColor) {
    out = out
      ? `${out};background-color:${token.bgColor}`
      : `background-color:${token.bgColor}`
  }
  const fs = token.fontStyle
  if (fs) {
    if (fs & FontStyle.Italic) {
      out = out
        ? `${out};font-style:italic`
        : 'font-style:italic'
    }
    if (fs & FontStyle.Bold) {
      out = out
        ? `${out};font-weight:bold`
        : 'font-weight:bold'
    }
    const underline = fs & FontStyle.Underline
    const strike = fs & FontStyle.Strikethrough
    if (underline && strike) {
      out = out
        ? `${out};text-decoration:underline line-through`
        : 'text-decoration:underline line-through'
    }
    else if (underline) {
      out = out
        ? `${out};text-decoration:underline`
        : 'text-decoration:underline'
    }
    else if (strike) {
      out = out
        ? `${out};text-decoration:line-through`
        : 'text-decoration:line-through'
    }
  }
  return out
}

export function mergeWhitespaceTokens(tokens: ThemedToken[][]): ThemedToken[][] {
  const lineCount = tokens.length
  const result: ThemedToken[][] = []

  for (let li = 0; li < lineCount; li++) {
    const line = tokens[li]
    const len = line.length
    if (len <= 1) {
      result[li] = line
      continue
    }

    const newLine: ThemedToken[] = []
    let carryOnContent = ''
    let firstOffset = 0
    let hasCarry = false

    for (let idx = 0; idx < len; idx++) {
      const token = line[idx]
      const fs = token.fontStyle
      const isDecorated = fs && ((fs & FontStyle.Underline) || (fs & FontStyle.Strikethrough))
      const couldMerge = !isDecorated

      if (couldMerge && idx + 1 < len && isWhitespaceOnly(token.content)) {
        if (!hasCarry) {
          firstOffset = token.offset
          hasCarry = true
        }
        carryOnContent += token.content
      }
      else if (hasCarry) {
        if (couldMerge) {
          newLine.push({
            ...token,
            offset: firstOffset,
            content: carryOnContent + token.content,
          })
        }
        else {
          newLine.push(
            {
              content: carryOnContent,
              offset: firstOffset,
            },
            token,
          )
        }
        hasCarry = false
        carryOnContent = ''
      }
      else {
        newLine.push(token)
      }
    }
    result[li] = newLine
  }

  return result
}

export function splitWhitespaceTokens(tokens: ThemedToken[][]): ThemedToken[][] {
  return tokens.map((line) => {
    return line.flatMap((token) => {
      if (isWhitespaceOnly(token.content))
        return token
      const match = token.content.match(RE_LEADING_TRAILING_WHITESPACE)
      if (!match)
        return token
      const [, leading, content, trailing] = match
      if (!leading && !trailing)
        return token

      const expanded = [
        {
          ...token,
          offset: token.offset + leading.length,
          content,
        },
      ]
      if (leading) {
        expanded.unshift({
          content: leading,
          offset: token.offset,
        })
      }
      if (trailing) {
        expanded.push({
          content: trailing,
          offset: token.offset + leading.length + content.length,
        })
      }
      return expanded
    })
  })
}

export function mergeAdjacentStyledTokens(tokens: ThemedToken[][]): ThemedToken[][] {
  return tokens.map((line) => {
    const newLine: ThemedToken[] = []
    for (const token of line) {
      if (newLine.length === 0) {
        newLine.push({ ...token })
        continue
      }

      const prevToken = newLine.at(-1)!
      const prevStyle = getTokenStyleString(prevToken)
      const currStyle = getTokenStyleString(token)

      const sameStyle = prevStyle === currStyle
      const sameAttrs = (!prevToken.htmlAttrs && !token.htmlAttrs)
        || JSON.stringify(prevToken.htmlAttrs) === JSON.stringify(token.htmlAttrs)

      if (sameStyle && sameAttrs) {
        prevToken.content += token.content
      }
      else {
        newLine.push({ ...token })
      }
    }
    return newLine
  })
}
