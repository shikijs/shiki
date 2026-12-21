import type { ShikiTransformer } from '@shikijs/types'
import { parseMetaLineRanges } from '../shared/utils'

const RE_ESCAPE_SPECIAL = /[.*+?^${}()|[\]\\]/g

function escapeRegExp(str: string): string {
  return str.replace(RE_ESCAPE_SPECIAL, '\\$&')
}

export interface TransformerMetaMapOptions {
  /**
   * Map of meta keys to CSS class name(s) applied to matched lines.
   *
   * @example `{ add: 'diff add', remove: 'diff remove' }`
   */
  classMap?: Record<string, string | string[]>
  /**
   * Class added to the `<pre>` element when at least one line is matched
   */
  classActivePre?: string
  /**
   * Class added to the `<code>` element when at least one line is matched
   */
  classActiveCode?: string
  /**
   * Interpret line numbers as 0-indexed
   *
   * @default false
   */
  zeroIndexed?: boolean
}

/**
 * Parse `key={1,3-5}` line ranges from the code snippet meta string and apply mapped classes to matching lines.
 */
export function transformerMetaMap(
  options: TransformerMetaMapOptions = {},
  name = '@shikijs/transformers:meta-map',
): ShikiTransformer {
  const {
    classMap = {},
    classActivePre,
    classActiveCode,
    zeroIndexed = false,
  } = options

  const keys = Object.keys(classMap)
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)

  const regex = keys.length > 0
    ? new RegExp(`(?<=^|\\s)(${keys.map(escapeRegExp).join('|')})=\\{([\\d,-]+)\\}`, 'g')
    : null

  return {
    name,
    code(code) {
      const rawMeta = this.options.meta?.__raw
      if (!rawMeta || !regex)
        return

      const lines = code.children.filter(i => i.type === 'element')
      let matched = false

      for (const match of rawMeta.matchAll(regex)) {
        const className = classMap[match[1]]
        for (const lineNumber of parseMetaLineRanges(match[2])) {
          const index = zeroIndexed
            ? lineNumber
            : lineNumber - 1
          const line = lines[index]
          if (line) {
            this.addClassToHast(line, className)
            matched = true
          }
        }
      }

      if (matched) {
        if (classActivePre)
          this.addClassToHast(this.pre, classActivePre)
        if (classActiveCode)
          this.addClassToHast(this.code, classActiveCode)
      }
    },
  }
}
