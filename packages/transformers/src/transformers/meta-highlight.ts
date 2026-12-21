import type { ShikiTransformer } from '@shikijs/types'
import { parseMetaLineRanges } from '../shared/utils'

const RE_HIGHLIGHT_LINES = /(?<=^|\s)\{([\d,-]+)\}/

export function parseMetaHighlightString(meta: string): number[] | null {
  if (!meta)
    return null

  const match = meta.match(RE_HIGHLIGHT_LINES)
  if (!match)
    return null

  return parseMetaLineRanges(match[1])
}

export interface TransformerMetaHighlightOptions {
  /**
   * Class for highlighted lines
   *
   * @default 'highlighted'
   */
  className?: string
  /**
   * Interpret line numbers as 0-indexed
   *
   * @default false
   */
  zeroIndexed?: boolean
  /**
   * Class added to the `<pre>` element when the current code has highlighted lines
   */
  classActivePre?: string
  /**
   * Class added to the `<code>` element when the current code has highlighted lines
   */
  classActiveCode?: string
}

const symbol = Symbol('highlighted-lines')

/**
 * Allow using `{1,3-5}` in the code snippet meta to mark highlighted lines.
 */
export function transformerMetaHighlight(
  options: TransformerMetaHighlightOptions = {},
): ShikiTransformer {
  const {
    className = 'highlighted',
    zeroIndexed = false,
    classActivePre,
    classActiveCode,
  } = options

  return {
    name: '@shikijs/transformers:meta-highlight',
    line(node, lineNumber) {
      if (!this.options.meta?.__raw)
        return

      const meta = this.meta as { [symbol]: number[] | null }
      meta[symbol] ??= parseMetaHighlightString(this.options.meta.__raw)

      const highlightedLines: number[] = meta[symbol] ?? []
      const effectiveLine = zeroIndexed
        ? lineNumber - 1
        : lineNumber

      if (highlightedLines.includes(effectiveLine)) {
        this.addClassToHast(node, className)
        if (classActivePre)
          this.addClassToHast(this.pre, classActivePre)
        if (classActiveCode)
          this.addClassToHast(this.code, classActiveCode)
      }

      return node
    },
  }
}
