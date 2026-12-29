import type { ShikiTransformer, ShikiTransformerContext } from '@shikijs/core'
import type { Element, Text } from 'hast'
import type { ParsedComments } from './parse-comments'
import { isPlainTextOptions, parseComments, v1ClearEndCommentPrefix, v3ClearEndCommentPrefix } from './parse-comments'

const RE_NOTATION = /#?\s*\[!code\b(?:\\.|[^\]])*\]/gi

export type MatchAlgorithm = 'v1' | 'v3'

export interface MatchAlgorithmOptions {
  /**
   * Match algorithm to use
   *
   * @see https://shiki.style/packages/transformers#matching-algorithm
   * @default 'v3'
   */
  matchAlgorithm?: MatchAlgorithm
}

export interface NotationTransformerOptions extends MatchAlgorithmOptions {
  /**
   * Remove lines that become empty after removing comment notations.
   * When set to `false`, standalone comment-only notation lines are kept as empty lines and receive the notation themselves (counting as the first line in multi-line ranges).
   *
   * @default true
   */
  removeEmptyLines?: boolean
}

export function createCommentNotationTransformer(
  name: string,
  regex: RegExp,
  onMatch: (
    this: ShikiTransformerContext,
    match: string[],
    line: Element,
    commentNode: Element,
    lines: Element[],
    index: number,
  ) => boolean,
  matchAlgorithm: MatchAlgorithm | undefined,
  removeEmptyLines = true,
): ShikiTransformer {
  matchAlgorithm ??= 'v3'

  return {
    name,
    code(code) {
      const lines = code.children.filter(i => i.type === 'element')
      const linesToRemove: (Element | Text)[] = []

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

      for (const comment of parsed) {
        if (comment.info[1].length === 0)
          continue

        let lineIdx = lines.indexOf(comment.line)
        const isStandaloneNotation = comment.info[1]
          .replace(RE_NOTATION, '')
          .replace(regex, '')
          .trim()
          .length === 0
        if (removeEmptyLines && comment.isLineCommentOnly && isStandaloneNotation && matchAlgorithm !== 'v1')
          lineIdx++

        let replaced = false
        comment.info[1] = comment.info[1].replace(regex, (...match) => {
          if (onMatch.call(this, match, comment.line, comment.token, lines, lineIdx)) {
            replaced = true
            return ''
          }

          return match[0]
        })

        if (!replaced)
          continue

        if (!removeEmptyLines) {
          data._shiki_notation_keep_empty_lines ??= new Set()
          data._shiki_notation_keep_empty_lines.add(comment.line)
        }

        if (matchAlgorithm === 'v1')
          comment.info[1] = v1ClearEndCommentPrefix(comment.info[1])
        else if (matchAlgorithm === 'v3')
          comment.info[1] = v3ClearEndCommentPrefix(comment.info[1])

        const isEmpty = comment.info[1].trim().length === 0
        // ignore comment node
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
          // Handle multi-token comments
          if (comment.additionalTokens) {
            // Remove additional tokens first (in reverse order to maintain indices)
            for (let j = comment.additionalTokens.length - 1; j >= 0; j--) {
              const additionalToken = comment.additionalTokens[j]
              const tokenIndex = comment.line.children.indexOf(additionalToken)
              if (tokenIndex !== -1) {
                comment.line.children.splice(tokenIndex, 1)
              }
            }
          }
          // Remove the main token
          comment.line.children.splice(comment.line.children.indexOf(comment.token), 1)
        }
        else {
          const head = comment.token.children[0]

          if (head.type === 'text') {
            head.value = comment.info.join('')

            // For multi-token comments, clear the additional tokens
            if (comment.additionalTokens) {
              for (const additionalToken of comment.additionalTokens) {
                const additionalHead = additionalToken.children[0]
                if (additionalHead?.type === 'text') {
                  additionalHead.value = ''
                }
              }
            }
          }
        }
      }

      for (const line of linesToRemove) {
        const index = code.children.indexOf(line)
        const nextLine = code.children[index + 1]
        let removeLength = 1
        if (nextLine?.type === 'text' && nextLine?.value === '\n')
          removeLength = 2
        code.children.splice(index, removeLength)
      }
    },
  }
}
