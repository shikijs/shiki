import type {
  DecorationItem,
  DecorationTransformType,
  OffsetOrPosition,
  ResolvedDecorationItem,
  ResolvedPosition,
  ShikiTransformer,
  ShikiTransformerContextMeta,
  ShikiTransformerContextSource,
} from '@shikijs/types'
import type { Element, ElementContent } from 'hast'
import { ShikiError } from '@shikijs/types'
import { addClassToHast, createPositionConverter, splitTokens } from './utils'

interface TransformerDecorationsInternalContext {
  decorations: ResolvedDecorationItem[]
  converter: ReturnType<typeof createPositionConverter>
  source: string
}

/**
 * A built-in transformer to add decorations to the highlighted code.
 */
export function transformerDecorations(): ShikiTransformer {
  const map = new WeakMap<ShikiTransformerContextMeta, TransformerDecorationsInternalContext>()

  function getContext(shiki: ShikiTransformerContextSource): TransformerDecorationsInternalContext {
    if (!map.has(shiki.meta)) {
      const converter = createPositionConverter(shiki.source)

      function normalizePosition(p: OffsetOrPosition): ResolvedPosition {
        if (typeof p === 'number') {
          if (p < 0 || p > shiki.source.length)
            throw new ShikiError(`Invalid decoration offset: ${p}. Code length: ${shiki.source.length}`)

          return {
            ...converter.indexToPos(p),
            offset: p,
          }
        }
        else {
          const line = converter.lines[p.line]
          if (line === undefined)
            throw new ShikiError(`Invalid decoration position ${JSON.stringify(p)}. Lines length: ${converter.lines.length}`)

          let character = p.character
          // Negative numbers are positions from the end of the line
          if (character < 0)
            character = line.length + character

          if (character < 0 || character > line.length)
            throw new ShikiError(`Invalid decoration position ${JSON.stringify(p)}. Line ${p.line} length: ${line.length}`)

          return {
            ...p,
            character,
            offset: converter.posToIndex(p.line, character),
          }
        }
      }

      const decorations = (shiki.options.decorations || [])
        .map((d): ResolvedDecorationItem => ({
          ...d,
          start: normalizePosition(d.start),
          end: normalizePosition(d.end),
        }))

      verifyIntersections(decorations)

      map.set(shiki.meta, {
        decorations,
        converter,
        source: shiki.source,
      })
    }

    return map.get(shiki.meta)!
  }

  return {
    name: 'shiki:decorations',
    tokens(tokens) {
      if (!this.options.decorations?.length)
        return
      const ctx = getContext(this)
      const breakpoints = ctx.decorations.flatMap(d => [d.start.offset, d.end.offset])
      const splitted = splitTokens(tokens, breakpoints)
      return splitted
    },
    code(codeEl) {
      if (!this.options.decorations?.length)
        return
      const ctx = getContext(this)

      const lines = [...codeEl.children].filter(i => i.type === 'element' && i.tagName === 'span') as Element[]

      if (lines.length !== ctx.converter.lines.length)
        throw new ShikiError(`Number of lines in code element (${lines.length}) does not match the number of lines in the source (${ctx.converter.lines.length}). Failed to apply decorations.`)

      function applyLineSection(line: number, start: number, end: number, decoration: DecorationItem): void {
        const lineEl = lines[line]
        let textLen = 0
        let startIndex = -1
        let endIndex = -1

        if (start === 0)
          startIndex = 0
        if (end === 0)
          endIndex = 0
        if (end === Number.POSITIVE_INFINITY)
          endIndex = lineEl.children.length

        if (startIndex === -1 || endIndex === -1) {
          const lineChildren = lineEl.children
          for (let i = 0, len = lineChildren.length; i < len; i++) {
            textLen += childTextLength(lineChildren[i])
            if (startIndex === -1 && textLen === start)
              startIndex = i + 1
            if (endIndex === -1 && textLen === end)
              endIndex = i + 1
            if (startIndex !== -1 && endIndex !== -1)
              break
          }
        }

        if (startIndex === -1)
          throw new ShikiError(`Failed to find start index for decoration ${JSON.stringify(decoration.start)}`)
        if (endIndex === -1)
          throw new ShikiError(`Failed to find end index for decoration ${JSON.stringify(decoration.end)}`)

        const children = lineEl.children.slice(startIndex, endIndex)

        // Full line decoration
        if (!decoration.alwaysWrap && children.length === lineEl.children.length) {
          applyDecoration(lineEl, decoration, 'line')
        }
        // Single token decoration
        else if (!decoration.alwaysWrap && children.length === 1 && children[0].type === 'element') {
          applyDecoration(children[0], decoration, 'token')
        }
        // Create a wrapper for the decoration
        else {
          const wrapper: Element = {
            type: 'element',
            tagName: 'span',
            properties: {},
            children,
          }

          const originalLength = children.length
          lineEl.children.splice(startIndex, originalLength, applyDecoration(wrapper, decoration, 'wrapper'))
        }
      }

      function applyLine(line: number, decoration: DecorationItem): void {
        lines[line] = applyDecoration(lines[line], decoration, 'line')
      }

      function applyDecoration(el: Element, decoration: DecorationItem, type: DecorationTransformType): Element {
        const properties = decoration.properties || {}
        const transform = decoration.transform || (i => i)

        el.tagName = decoration.tagName || 'span'
        el.properties = {
          ...el.properties,
          ...properties,
          class: el.properties.class,
        }
        if (decoration.properties?.class)
          addClassToHast(el, decoration.properties.class as string[])
        el = transform(el, type) || el
        return el
      }

      const lineApplies: (() => void)[] = []

      // Apply decorations in reverse order so the nested ones get applied first.
      const sorted = ctx.decorations.sort((a, b) => b.start.offset - a.start.offset || a.end.offset - b.end.offset)
      for (const decoration of sorted) {
        const { start, end } = decoration
        if (start.line === end.line) {
          applyLineSection(start.line, start.character, end.character, decoration)
        }
        else if (start.line < end.line) {
          applyLineSection(start.line, start.character, Number.POSITIVE_INFINITY, decoration)
          for (let i = start.line + 1; i < end.line; i++)
            lineApplies.push(() => applyLine(i, decoration))
          applyLineSection(end.line, 0, end.character, decoration)
        }
      }

      // Apply line decorations in reverse push order.
      for (let i = lineApplies.length - 1; i >= 0; i--)
        lineApplies[i]()
    },
  }
}

function verifyIntersections(items: ResolvedDecorationItem[]): void {
  if (areDecorationsNested(items))
    return

  // Find the first invalid pair in input order for the error message.
  for (let i = 0; i < items.length; i++) {
    const foo = items[i]
    if (foo.start.offset > foo.end.offset)
      throw new ShikiError(`Invalid decoration range: ${JSON.stringify(foo.start)} - ${JSON.stringify(foo.end)}`)

    for (let j = i + 1; j < items.length; j++) {
      const bar = items[j]
      const isFooHasBarStart = foo.start.offset <= bar.start.offset && bar.start.offset < foo.end.offset
      const isFooHasBarEnd = foo.start.offset < bar.end.offset && bar.end.offset <= foo.end.offset
      const isBarHasFooStart = bar.start.offset <= foo.start.offset && foo.start.offset < bar.end.offset
      const isBarHasFooEnd = bar.start.offset < foo.end.offset && foo.end.offset <= bar.end.offset
      if (isFooHasBarStart || isFooHasBarEnd || isBarHasFooStart || isBarHasFooEnd) {
        if (isFooHasBarStart && isFooHasBarEnd)
          continue // nested
        if (isBarHasFooStart && isBarHasFooEnd)
          continue // nested
        if (isBarHasFooStart && foo.start.offset === foo.end.offset)
          continue // leading adjacent empty
        if (isFooHasBarEnd && bar.start.offset === bar.end.offset)
          continue // trailing adjacent empty
        throw new ShikiError(`Decorations ${JSON.stringify(foo.start)} and ${JSON.stringify(bar.start)} intersect.`)
      }
    }
  }
}

/**
 * Checks in O(n log n) time that every pair of decorations is valid, as `verifyIntersections` defines it.
 */
function areDecorationsNested(items: ResolvedDecorationItem[]): boolean {
  const ranges: ResolvedDecorationItem[] = []
  // Offset -> index of the first non-empty decoration starting there.
  const firstStart = new Map<number, number>()
  // Offset -> index of the last non-empty decoration ending there.
  const lastEnd = new Map<number, number>()
  for (let i = 0; i < items.length; i++) {
    const { start, end } = items[i]
    if (start.offset > end.offset)
      return false
    if (start.offset === end.offset)
      continue
    ranges.push(items[i])
    if (!firstStart.has(start.offset))
      firstStart.set(start.offset, i)
    lastEnd.set(end.offset, i)
  }

  // An empty decoration may touch the start of a later decoration or the end of an earlier one.
  for (let i = 0; i < items.length; i++) {
    const { start, end } = items[i]
    if (start.offset === end.offset
      && ((firstStart.get(start.offset) ?? i) < i || (lastEnd.get(start.offset) ?? i) > i)) {
      return false
    }
  }

  // Non-empty decorations must nest or be disjoint; sharing a boundary is allowed.
  ranges.sort((a, b) => a.start.offset - b.start.offset || b.end.offset - a.end.offset)
  const ends: number[] = []
  for (const { start, end } of ranges) {
    while (ends.length && ends.at(-1)! <= start.offset)
      ends.pop()
    if (ends.length && end.offset > ends.at(-1)!)
      return false
    ends.push(end.offset)
  }
  return true
}

function childTextLength(el: ElementContent): number {
  if (el.type === 'text')
    return el.value.length
  if (el.type === 'element') {
    const children = el.children
    if (children.length === 1 && children[0].type === 'text')
      return children[0].value.length
    let len = 0
    for (let i = 0; i < children.length; i++)
      len += childTextLength(children[i])
    return len
  }
  return 0
}
