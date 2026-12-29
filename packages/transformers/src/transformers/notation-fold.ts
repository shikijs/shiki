import type { ShikiTransformer } from '@shikijs/types'
import type { Element, ElementContent } from 'hast'
import type { NotationTransformerOptions } from '../shared/notation-transformer'
import type { ParsedComments } from '../shared/parse-comments'
import { isPlainTextOptions, parseComments, v1ClearEndCommentPrefix, v3ClearEndCommentPrefix } from '../shared/parse-comments'

const RE_NOTATION = /#?\s*\[!code\b(?:\\.|[^\]])*\]/gi
const RE_NEXT_NOTATION = /#?[ \t]*\[!code\b/i
const RE_FOLD_NOTATION = /#?\s*\[!code fold(?::(end|\d+|start))?\]/i
const RE_REGION = /^[ \t]*#(end)?region(?=[ \t]|$)/i
const RE_HASH_REGION = /^(end)?region(?=[ \t]|$)/i

export interface TransformerNotationFoldOptions extends NotationTransformerOptions {
  /**
   * Class for the `<details>` fold container element
   *
   * @default 'fold'
   */
  classFold?: string
  /**
   * Class for the `<summary>` fold header element
   *
   * @default 'fold-summary'
   */
  classFoldSummary?: string
  /**
   * Class added to the `<pre>` element when the current code has folds
   *
   * @default 'has-fold'
   */
  classActivePre?: string
  /**
   * Class added to the `<code>` element when the current code has folds
   */
  classActiveCode?: string
  /**
   * Whether folded regions are expanded by default (`<details open>`)
   *
   * @default true
   */
  defaultOpen?: boolean
  /**
   * Also match editor region comments (`#region` / `#endregion`)
   *
   * @default true
   */
  matchRegion?: boolean
}

type FoldDirective
  = | { kind: 'shiki' | 'region', action: 'start', label?: string }
    | { kind: 'shiki' | 'region', action: 'end' }
    | { kind: 'shiki', action: 'count', count: number, label?: string }

interface OpenFold {
  start: number
  label?: string
  order: number
}

interface RawFold {
  lines: Element[]
  label?: string
  order: number
}

interface ResolvedFold {
  start: number
  end: number
  label?: string
  order: number
}

function sliceTrailingLabel(after: string): { segmentLength: number, label?: string } {
  const nextNotationIdx = after.search(RE_NEXT_NOTATION)
  const segment = nextNotationIdx === -1
    ? after
    : after.slice(0, nextNotationIdx)
  return {
    segmentLength: segment.length,
    label: segment.trim() || undefined,
  }
}

function parseFoldContent(
  content: string,
  prefix: string,
  matchRegion: boolean,
): { remaining: string, directives: FoldDirective[] } {
  let remaining = content
  const directives: FoldDirective[] = []

  while (true) {
    const match = RE_FOLD_NOTATION.exec(remaining)
    if (!match)
      break

    const matchStart = match.index
    const matchEnd = matchStart + match[0].length
    const arg = match[1]?.toLowerCase()

    if (arg === 'end') {
      directives.push({ kind: 'shiki', action: 'end' })
      remaining = remaining.slice(0, matchStart) + remaining.slice(matchEnd)
      continue
    }

    const { segmentLength, label } = sliceTrailingLabel(remaining.slice(matchEnd))
    if (arg === 'start') {
      directives.push({ kind: 'shiki', action: 'start', label })
    }
    else {
      directives.push({
        kind: 'shiki',
        action: 'count',
        count: arg
          ? Number.parseInt(arg, 10)
          : 1,
        label,
      })
    }
    remaining = remaining.slice(0, matchStart) + remaining.slice(matchEnd + segmentLength)
  }

  if (matchRegion && remaining.length > 0) {
    const match = RE_REGION.exec(remaining) ?? (prefix === '#'
      ? RE_HASH_REGION.exec(remaining)
      : null)
    if (match) {
      const matchEnd = match[0].length
      const { segmentLength, label } = sliceTrailingLabel(remaining.slice(matchEnd))
      if (match[1])
        directives.push({ kind: 'region', action: 'end' })
      else
        directives.push({ kind: 'region', action: 'start', label })
      remaining = remaining.slice(matchEnd + segmentLength)
    }
  }

  return { remaining, directives }
}

/**
 * Allow using `[!code fold:start]` / `[!code fold:end]`, `[!code fold:N]`,
 * and `#region` / `#endregion` comments to wrap foldable code regions in native
 * `<details>` / `<summary>` elements without client-side JavaScript.
 */
export function transformerNotationFold(
  options: TransformerNotationFoldOptions = {},
): ShikiTransformer {
  const {
    classFold = 'fold',
    classFoldSummary = 'fold-summary',
    classActivePre = 'has-fold',
    classActiveCode = undefined,
    defaultOpen = true,
    matchRegion = true,
    matchAlgorithm = 'v3',
    removeEmptyLines = true,
  } = options

  const pendingFolds = new WeakMap<Element, RawFold[]>()

  return {
    name: '@shikijs/transformers:notation-fold',
    code(code) {
      if (this.structure !== 'classic')
        return

      const lines = code.children.filter((i): i is Element => i.type === 'element')
      const linesToRemove: Element[] = []

      code.data ??= {} as any
      const data = code.data as {
        _shiki_notation?: ParsedComments
        _shiki_notation_keep_empty_lines?: Set<Element>
      }

      data._shiki_notation ??= parseComments(
        lines,
        ['jsx', 'tsx'].includes(this.options.lang),
        matchAlgorithm,
        {
          plain: isPlainTextOptions(this.options),
        },
      )
      const parsed = data._shiki_notation

      const openShiki: OpenFold[] = []
      const openRegion: OpenFold[] = []
      const rawFolds: RawFold[] = []
      let orderCounter = 0

      function recordRange(start: number, end: number, label: string | undefined, order: number): void {
        const limit = Math.min(end, lines.length)
        if (start >= limit)
          return
        rawFolds.push({
          lines: lines.slice(start, limit),
          label,
          order,
        })
      }

      for (const comment of parsed) {
        if (comment.info[1].length === 0)
          continue

        const rawLineIdx = lines.indexOf(comment.line)
        if (rawLineIdx === -1)
          continue

        const prefix = comment.info[0].trim()
        // Avoid matching quoted string literals (e.g. `const s = "#region"`)
        if ((prefix === '"' || prefix === '\'') && comment.info[1].trimEnd().endsWith(prefix))
          continue

        const { remaining, directives } = parseFoldContent(comment.info[1], prefix, matchRegion)
        if (directives.length === 0)
          continue

        let lineIdx = rawLineIdx
        const isStandaloneNotation = remaining.replace(RE_NOTATION, '').trim().length === 0
        if (removeEmptyLines && comment.isLineCommentOnly && isStandaloneNotation && matchAlgorithm !== 'v1')
          lineIdx++

        for (const directive of directives) {
          if (directive.action === 'start') {
            const stack = directive.kind === 'region'
              ? openRegion
              : openShiki
            stack.push({ start: lineIdx, label: directive.label, order: orderCounter++ })
          }
          else if (directive.action === 'end') {
            const stack = directive.kind === 'region'
              ? openRegion
              : openShiki
            const open = stack.pop()
            if (open) {
              const end = lineIdx > rawLineIdx
                ? rawLineIdx
                : rawLineIdx + 1
              recordRange(open.start, end, open.label, open.order)
            }
          }
          else if (directive.count > 0) {
            recordRange(lineIdx, lineIdx + directive.count, directive.label, orderCounter++)
          }
        }

        comment.info[1] = remaining

        if (!removeEmptyLines) {
          data._shiki_notation_keep_empty_lines ??= new Set()
          data._shiki_notation_keep_empty_lines.add(comment.line)
        }

        if (matchAlgorithm === 'v1')
          comment.info[1] = v1ClearEndCommentPrefix(comment.info[1])
        else if (matchAlgorithm === 'v3')
          comment.info[1] = v3ClearEndCommentPrefix(comment.info[1])

        const isEmpty = comment.info[1].trim().length === 0
        if (isEmpty)
          comment.info[1] = ''

        const shouldRemoveEmptyLine = removeEmptyLines && !data._shiki_notation_keep_empty_lines?.has(comment.line)
        if (isEmpty && comment.isLineCommentOnly && shouldRemoveEmptyLine) {
          linesToRemove.push(comment.line)
        }
        else if (isEmpty && comment.isJsxStyle) {
          comment.line.children.splice(comment.line.children.indexOf(comment.token) - 1, 3)
        }
        else if (isEmpty) {
          if (comment.additionalTokens) {
            for (let j = comment.additionalTokens.length - 1; j >= 0; j--) {
              const tokenIndex = comment.line.children.indexOf(comment.additionalTokens[j])
              if (tokenIndex !== -1)
                comment.line.children.splice(tokenIndex, 1)
            }
          }
          const tokenIndex = comment.line.children.indexOf(comment.token)
          if (tokenIndex !== -1)
            comment.line.children.splice(tokenIndex, 1)
        }
        else {
          const head = comment.token.children[0]
          if (head?.type === 'text') {
            head.value = comment.info.join('')
            if (comment.additionalTokens) {
              for (const additionalToken of comment.additionalTokens) {
                const additionalHead = additionalToken.children[0]
                if (additionalHead?.type === 'text')
                  additionalHead.value = ''
              }
            }
          }
        }
      }

      for (const open of openShiki)
        recordRange(open.start, lines.length, open.label, open.order)
      for (const open of openRegion)
        recordRange(open.start, lines.length, open.label, open.order)

      for (const line of linesToRemove) {
        const index = code.children.indexOf(line)
        if (index === -1)
          continue
        const nextLine = code.children[index + 1]
        const prevLine = code.children[index - 1]
        if (nextLine?.type === 'text' && nextLine.value === '\n')
          code.children.splice(index, 2)
        else if (prevLine?.type === 'text' && prevLine.value === '\n')
          code.children.splice(index - 1, 2)
        else
          code.children.splice(index, 1)
      }

      if (rawFolds.length > 0)
        pendingFolds.set(code, rawFolds)
    },
    pre() {
      const code = this.code
      const rawFolds = pendingFolds.get(code)
      if (!rawFolds?.length)
        return
      pendingFolds.delete(code)

      const hasLineBreaks = code.children.some(child => child.type === 'text' && child.value === '\n')
      const survivingLines: Element[] = []
      const lineIndexMap = new Map<Element, number>()

      for (const child of code.children) {
        if (child.type === 'element') {
          lineIndexMap.set(child, survivingLines.length)
          survivingLines.push(child)
        }
      }

      if (survivingLines.length === 0)
        return

      const resolved: ResolvedFold[] = []
      for (const raw of rawFolds) {
        let start = Number.POSITIVE_INFINITY
        let end = -1
        for (const line of raw.lines) {
          const idx = lineIndexMap.get(line)
          if (idx !== undefined) {
            if (idx < start)
              start = idx
            if (idx > end)
              end = idx
          }
        }
        if (start <= end) {
          resolved.push({
            start,
            end,
            label: raw.label,
            order: raw.order,
          })
        }
      }

      if (resolved.length === 0)
        return

      resolved.sort((a, b) =>
        a.start - b.start
        || b.end - a.end
        || a.order - b.order,
      )

      let foldIdx = 0

      function appendChild(children: ElementContent[], node: Element): void {
        if (hasLineBreaks && node.tagName !== 'details') {
          const prev = children[children.length - 1]
          if (prev?.type === 'element' && prev.tagName !== 'details')
            children.push({ type: 'text', value: '\n' })
        }
        children.push(node)
      }

      function buildRange(from: number, to: number): ElementContent[] {
        const children: ElementContent[] = []
        let cursor = from

        while (cursor <= to) {
          while (foldIdx < resolved.length && resolved[foldIdx].start < cursor)
            foldIdx++

          if (foldIdx < resolved.length && resolved[foldIdx].start === cursor) {
            const fold = resolved[foldIdx++]
            const foldEnd = Math.min(fold.end, to)

            const summary: Element = {
              type: 'element',
              tagName: 'summary',
              properties: classFoldSummary
                ? { class: classFoldSummary }
                : {},
              children: fold.label
                ? [
                    { type: 'text', value: fold.label },
                  ]
                : [],
            }

            const detailsProps: Element['properties'] = {}
            if (classFold)
              detailsProps.class = classFold
            if (defaultOpen)
              detailsProps.open = true

            const details: Element = {
              type: 'element',
              tagName: 'details',
              properties: detailsProps,
              children: [
                summary,
                ...buildRange(cursor, foldEnd),
              ],
            }

            appendChild(children, details)
            cursor = foldEnd + 1
          }
          else {
            appendChild(children, survivingLines[cursor])
            cursor++
          }
        }

        return children
      }

      code.children = buildRange(0, survivingLines.length - 1)

      if (classActivePre)
        this.addClassToHast(this.pre, classActivePre)
      if (classActiveCode)
        this.addClassToHast(this.code, classActiveCode)
    },
  }
}
