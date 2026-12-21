import type { ShikiTransformer, ShikiTransformerContext } from '@shikijs/types'
import type { Element } from 'hast'
import type { NotationTransformerOptions } from '../shared/notation-transformer'
import { createCommentNotationTransformer } from '../shared/notation-transformer'

const RE_ESCAPE_SPECIAL = /[.*+?^${}()|[\]\\]/g

export interface TransformerNotationMapOptions extends NotationTransformerOptions {
  classMap?: Record<string, string | string[]>
  /**
   * Class added to the <pre> element when the current code has diff
   */
  classActivePre?: string
  /**
   * Class added to the <code> element when the current code has diff
   */
  classActiveCode?: string
}

function escapeRegExp(str: string): string {
  return str.replace(RE_ESCAPE_SPECIAL, '\\$&')
}

export function transformerNotationMap(
  options: TransformerNotationMapOptions = {},
  name = '@shikijs/transformers:notation-map',
): ShikiTransformer {
  const {
    classMap = {},
    classActivePre = undefined,
    classActiveCode = undefined,
  } = options

  let openStarts: Map<string, number[]> | undefined
  let currentLines: Element[] | undefined

  function applyRange(
    this: ShikiTransformerContext,
    lines: Element[],
    start: number,
    end: number,
    className: string | string[],
  ): void {
    const limit = Math.min(end, lines.length)
    if (start >= limit)
      return

    for (let i = start; i < limit; i++) {
      this.addClassToHast(lines[i], className)
    }

    if (classActivePre)
      this.addClassToHast(this.pre, classActivePre)
    if (classActiveCode)
      this.addClassToHast(this.code, classActiveCode)
  }

  const transformer = createCommentNotationTransformer(
    name,
    new RegExp(`#?\\s*\\[!code (${Object.keys(classMap).map(escapeRegExp).join('|')})(:(?:\\d+|start|end))?\\]`, 'gi'),
    function ([_, match, range = ':1'], line, _comment, lines, index) {
      currentLines = lines
      const rangeValue = range.slice(1).toLowerCase()

      if (rangeValue === 'start') {
        openStarts ??= new Map()
        const stack = openStarts.get(match) ?? []
        stack.push(index)
        openStarts.set(match, stack)
        return true
      }

      if (rangeValue === 'end') {
        const start = openStarts?.get(match)?.pop()
        if (start === undefined)
          return true

        const rawIdx = lines.indexOf(line)
        const end = index > rawIdx
          ? rawIdx
          : rawIdx + 1
        applyRange.call(this, lines, start, end, classMap[match])
        return true
      }

      const lineNum = Number.parseInt(rangeValue, 10)
      applyRange.call(this, lines, index, index + lineNum, classMap[match])
      return true
    },
    options.matchAlgorithm,
    options.removeEmptyLines,
  )

  const baseCode = transformer.code!
  transformer.code = function (code) {
    try {
      const result = baseCode.call(this, code)
      if (openStarts && currentLines) {
        for (const [match, stack] of openStarts) {
          for (const start of stack) {
            applyRange.call(this, currentLines, start, currentLines.length, classMap[match])
          }
        }
      }
      return result
    }
    finally {
      openStarts = undefined
      currentLines = undefined
    }
  }

  return transformer
}
