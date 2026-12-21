import type { CodeOptionsMultipleThemes, ThemedToken, ThemedTokenWithVariants, TokenStyles } from '@shikijs/types'
import { ShikiError } from '@shikijs/types'
import { FontStyle } from '@shikijs/vscode-textmate'
import { DEFAULT_COLOR_LIGHT_DARK } from './constants'

/**
 * Split a token into multiple tokens by given offsets.
 *
 * The offsets are relative to the token, and should be sorted.
 */
export function splitToken<
  T extends Pick<ThemedToken, 'content' | 'offset'>,
>(
  token: T,
  offsets: number[],
): T[] {
  let lastOffset = 0
  const tokens: T[] = []
  const content = token.content
  const baseOffset = token.offset

  for (let i = 0; i < offsets.length; i++) {
    const offset = offsets[i]
    if (offset > lastOffset) {
      tokens.push({
        ...token,
        content: content.slice(lastOffset, offset),
        offset: baseOffset + lastOffset,
      })
    }
    lastOffset = offset
  }

  if (lastOffset < content.length) {
    tokens.push({
      ...token,
      content: content.slice(lastOffset),
      offset: baseOffset + lastOffset,
    })
  }

  return tokens
}

function findFirstBreakpointAfter(breakpoints: number[], offset: number): number {
  let start = 0
  let end = breakpoints.length

  while (start < end) {
    const middle = start + ((end - start) >> 1)
    if (breakpoints[middle] <= offset)
      start = middle + 1
    else
      end = middle
  }

  return start
}

/**
 * Split 2D tokens array by given breakpoints.
 */
export function splitTokens<
  T extends Pick<ThemedToken, 'content' | 'offset'>,
>(
  tokens: T[][],
  breakpoints: number[] | Set<number>,
): T[][] {
  const sorted = [
    ...(breakpoints instanceof Set
      ? breakpoints
      : new Set(breakpoints)),
  ].sort((a, b) => a - b)

  const sortedLen = sorted.length
  if (!sortedLen)
    return tokens

  const lineCount = tokens.length
  const out: T[][] = []
  let bpIdx = 0
  let prevOffset = -1

  for (let li = 0; li < lineCount; li++) {
    const line = tokens[li]
    const lineLen = line.length
    if (lineLen === 0) {
      out[li] = line
      continue
    }

    let newLine: T[] | null = null
    for (let ti = 0; ti < lineLen; ti++) {
      const token = line[ti]
      const tokenOffset = token.offset
      const tokenLen = token.content.length
      const tokenEnd = tokenOffset + tokenLen

      // Fast linear advance when tokens are monotonically ordered; binary-search fallback otherwise
      if (tokenOffset < prevOffset) {
        bpIdx = findFirstBreakpointAfter(sorted, tokenOffset)
      }
      else {
        while (bpIdx < sortedLen && sorted[bpIdx] <= tokenOffset)
          bpIdx++
      }
      prevOffset = tokenOffset

      if (bpIdx >= sortedLen || sorted[bpIdx] >= tokenEnd) {
        if (newLine !== null)
          newLine.push(token)
        continue
      }

      if (newLine === null) {
        newLine = line.slice(0, ti)
      }

      let lastOffset = 0
      const content = token.content
      while (bpIdx < sortedLen && sorted[bpIdx] < tokenEnd) {
        const rel = sorted[bpIdx++] - tokenOffset
        if (rel > lastOffset) {
          newLine.push({
            ...token,
            content: content.slice(lastOffset, rel),
            offset: tokenOffset + lastOffset,
          })
          lastOffset = rel
        }
      }
      if (lastOffset < tokenLen) {
        newLine.push({
          ...token,
          content: content.slice(lastOffset),
          offset: tokenOffset + lastOffset,
        })
      }
    }
    out[li] = newLine ?? line
  }

  return out
}

export function flatTokenVariants(
  merged: ThemedTokenWithVariants,
  variantsOrder: string[],
  cssVariablePrefix: string,
  defaultColor: CodeOptionsMultipleThemes['defaultColor'],
  colorsRendering: CodeOptionsMultipleThemes['colorsRendering'] = 'css-vars',
): ThemedToken {
  const token: ThemedToken = {
    content: merged.content,
    explanation: merged.explanation,
    offset: merged.offset,
  }

  const count = variantsOrder.length
  const styles: Record<string, string>[] = []
  const styleKeys: string[] = []

  for (let i = 0; i < count; i++) {
    const s = getTokenStyleObject(merged.variants[variantsOrder[i]])
    styles[i] = s
    for (const key in s) {
      if (!styleKeys.includes(key))
        styleKeys.push(key)
    }
  }

  const mergedStyles: Record<string, string> = {}
  const keyCount = styleKeys.length
  if (keyCount === 0) {
    token.htmlStyle = mergedStyles
    return token
  }

  const isLightDark = defaultColor === DEFAULT_COLOR_LIGHT_DARK && count > 1
  const isCssVars = colorsRendering === 'css-vars'
  let lightIndex = -1
  let darkIndex = -1
  if (isLightDark) {
    lightIndex = variantsOrder.indexOf('light')
    darkIndex = variantsOrder.indexOf('dark')
  }

  for (let idx = 0; idx < count; idx++) {
    const cur = styles[idx]
    const prefix = cssVariablePrefix + variantsOrder[idx]

    for (let ki = 0; ki < keyCount; ki++) {
      const key = styleKeys[ki]
      const value = cur[key] || 'inherit'

      if (idx === 0 && defaultColor && (key === 'color' || key === 'background-color')) {
        if (isLightDark) {
          if (lightIndex === -1 || darkIndex === -1)
            throw new ShikiError('When using `defaultColor: "light-dark()"`, you must provide both `light` and `dark` themes')
          const lightValue = styles[lightIndex][key] || 'inherit'
          const darkValue = styles[darkIndex][key] || 'inherit'
          mergedStyles[key] = `light-dark(${lightValue}, ${darkValue})`
          if (isCssVars) {
            mergedStyles[key === 'color'
              ? prefix
              : `${prefix}-bg`] = value
          }
        }
        else {
          mergedStyles[key] = value
        }
      }
      else if (isCssVars) {
        const varKey = key === 'color'
          ? prefix
          : key === 'background-color'
            ? `${prefix}-bg`
            : `${prefix}-${key}`
        mergedStyles[varKey] = value
      }
    }
  }

  token.htmlStyle = mergedStyles
  return token
}

export function getTokenStyleObject(token: TokenStyles): Record<string, string> {
  const styles: Record<string, string> = {}
  if (token.color)
    styles.color = token.color
  if (token.bgColor)
    styles['background-color'] = token.bgColor
  if (token.fontStyle) {
    if (token.fontStyle & FontStyle.Italic)
      styles['font-style'] = 'italic'
    if (token.fontStyle & FontStyle.Bold)
      styles['font-weight'] = 'bold'
    const underline = token.fontStyle & FontStyle.Underline
    const strike = token.fontStyle & FontStyle.Strikethrough
    if (underline && strike)
      styles['text-decoration'] = 'underline line-through'
    else if (underline)
      styles['text-decoration'] = 'underline'
    else if (strike)
      styles['text-decoration'] = 'line-through'
  }
  return styles
}

export function stringifyTokenStyle(token: string | Record<string, string>): string {
  if (typeof token === 'string')
    return token
  let out = ''
  for (const key in token) {
    out = out
      ? `${out};${key}:${token[key]}`
      : `${key}:${token[key]}`
  }
  return out
}
