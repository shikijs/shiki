import type { ShikiTransformer, ThemedToken } from '@shikijs/types'
import { splitToken } from '@shikijs/core'
import Color from 'colorjs.io'
import { NAMED_COLORS } from './shared/named-colors'

const HEXRegex = /#[0-9a-f]{3,8}\b/gi
const RGBHSLRegex = /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\([\d\s\-,./%]+\)/gi
const namedColorsRegex = new RegExp(`(?<=[\\s:])(${NAMED_COLORS})(?=[\\s;]|$)`, 'gi')

const enableDetectNamedColorLangs = [
  'css',
  'less',
  'scss',
  'sass',
  'stylus',
]

export interface TransformerColorHighlightOptions {
  /**
   * Custom function to determine foreground color based on background color.
   *
   * Return `null` to skip highlighting.
   *
   * By default it uses `colorjs.io` to determine the luminance of the color.
   */
  getForegroundColor?: (color: string) => string | null
  /**
   * Custom HTML style for highlighted color.
   *
   * @default `{ display: 'inline-block', padding: '0 0.15em', margin: '0 -0.15em', 'border-radius': '0.2em' }`
   */
  htmlStyle?: Record<string, string>
}

export interface ColorUsage {
  start: number
  end: number
  color: string
}

interface ResolvedColorUsage extends ColorUsage {
  foreground: string
}

export function defaultGetForegroundColor(color: string): string | null {
  let c: Color

  try {
    c = new Color(color)
  }
  catch {
    // Failed to parse
    return null
  }

  if (c.alpha <= 0.3) {
    return 'inherit'
  }

  const [, s, l] = c.hsl

  if (l === null || s === null) {
    return null
  }

  if (l > 60) {
    return '#000000'
  }
  else if (l < 30) {
    return '#ffffff'
  }

  if (s < 40) {
    return l > 40
      ? '#000000'
      : '#ffffff'
  }

  return '#ffffff'
}

export function detectColorUsage(code: string, lang: string): ColorUsage[] {
  const usages: ColorUsage[] = []

  for (const match of code.matchAll(HEXRegex)) {
    const color = match[0]
    // Skip invalid hex lengths (valid: 3, 4, 6, 8)
    if (![3, 4, 6, 8].includes(color.length - 1)) {
      continue
    }
    const start = match.index
    const end = start + color.length
    usages.push({ start, end, color })
  }

  // rgb(a) / hsl(a) / hwb / lab / lch / oklab / oklch
  for (const match of code.matchAll(RGBHSLRegex)) {
    const color = match[0]
    const start = match.index
    const end = start + color.length
    usages.push({ start, end, color })
  }

  // Named colors in CSS-like languages
  if (enableDetectNamedColorLangs.includes(lang.toLowerCase())) {
    for (const match of code.matchAll(namedColorsRegex)) {
      const color = match[0]
      const start = match.index
      const end = start + color.length
      usages.push({ start, end, color })
    }
  }

  return usages
    .sort((a, b) => a.start - b.start)
}

/**
 * Highlight color literals (hex, CSS color functions, and CSS named colors)
 * inline with matching background and contrast-adjusted foreground colors.
 */
export function transformerColorHighlight(
  options: TransformerColorHighlightOptions = {},
): ShikiTransformer {
  const {
    getForegroundColor = defaultGetForegroundColor,
    htmlStyle = {
      'display': 'inline-block',
      'padding': '0 0.15em',
      'margin': '0 -0.15em',
      'border-radius': '0.2em',
    },
  } = options

  return {
    name: '@shikijs/transformers:color-highlight',
    tokens(tokens) {
      const usages: ResolvedColorUsage[] = []
      for (const usage of detectColorUsage(this.source, this.options.lang)) {
        const foreground = getForegroundColor(usage.color)
        if (foreground) {
          usages.push({
            ...usage,
            foreground,
          })
        }
      }
      if (!usages.length)
        return

      return tokens.map((line) => {
        if (!line.length)
          return line
        const start = line[0]
        const end = line[line.length - 1]
        const lineUsages = usages
          .filter(i => start.offset <= i.start && i.end <= end.offset + end.content.length)
        if (!lineUsages.length)
          return line

        const breakpoints = lineUsages.flatMap(i => [i.start, i.end])
        const splitted = line.flatMap((token) => {
          const localBreakpoints = breakpoints
            .filter(i => token.offset < i && i < token.offset + token.content.length)
            .map(i => i - token.offset)
          return splitToken(token, localBreakpoints)
        })

        const result: ThemedToken[] = []
        const buffer: ThemedToken[] = []
        let current: ResolvedColorUsage | undefined

        function handleBuffer(): void {
          if (!current)
            return
          result.push({
            offset: buffer[0].offset,
            content: buffer.map(i => i.content).join(''),
            bgColor: current.color,
            color: current.foreground,
            htmlStyle: {
              'background-color': current.color,
              'color': current.foreground,
              ...htmlStyle,
            },
          })
          buffer.length = 0
          current = undefined
        }

        for (const t of splitted) {
          const usage = lineUsages.find(i => i.start <= t.offset && t.offset + t.content.length <= i.end)
          if (!usage) {
            handleBuffer()
            result.push(t)
            continue
          }

          if (current && current !== usage)
            handleBuffer()

          current = usage
          buffer.push(t)
        }

        handleBuffer()
        return result
      })
    },
  }
}
