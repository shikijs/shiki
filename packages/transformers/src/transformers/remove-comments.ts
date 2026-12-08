import type { ShikiTransformer, ThemedToken, ThemedTokenExplanation } from '@shikijs/types'

export interface TransformerRemoveCommentsOptions {
  /**
   * Remove lines that become empty after removing comments.
   * @default true
   */
  removeEmptyLines?: boolean

  /**
   * Filter which comments to remove. Return `true` to remove the comment,
   * or `false` to keep it.
   *
   * Receives the combined text of a contiguous comment run on a line and its
   * underlying tokens (themes and grammars may split a single comment across
   * multiple tokens).
   *
   * When a `RegExp` is provided, comments matching it are removed.
   */
  filter?: RegExp | ((comment: string, tokens: ThemedToken[]) => boolean)
}

function isCommentExplanation(exp: ThemedTokenExplanation): boolean {
  return exp.scopes.some(s => s.scopeName.startsWith('comment'))
}

function isCommentDelimiterExplanation(exp: ThemedTokenExplanation): boolean {
  return exp.scopes.some(s => s.scopeName.startsWith('punctuation.definition.comment'))
}

function isCommentToken(token: ThemedToken): boolean {
  return !!token.explanation?.some(isCommentExplanation)
}

function getCommentContent(tokens: ThemedToken[]): string {
  const first = tokens[0]
  let firstContent = first.content
  if (first.explanation?.length) {
    let explainedLen = 0
    for (const exp of first.explanation)
      explainedLen += exp.content.length
    const prefixLen = firstContent.length - explainedLen
    if (prefixLen > 0 && !firstContent.slice(0, prefixLen).trim())
      firstContent = firstContent.slice(prefixLen)
  }
  if (tokens.length === 1)
    return firstContent
  let content = firstContent
  for (let i = 1; i < tokens.length; i++)
    content += tokens[i].content
  return content
}

/**
 * Remove comments from the code.
 */
export function transformerRemoveComments(
  options: TransformerRemoveCommentsOptions = {},
): ShikiTransformer {
  const {
    removeEmptyLines = true,
    filter,
  } = options

  const shouldRemove = filter
    ? typeof filter === 'function'
      ? filter
      : (comment: string) => {
          if (filter.global || filter.sticky)
            filter.lastIndex = 0
          return filter.test(comment)
        }
    : undefined

  return {
    name: '@shikijs/transformers:remove-comments',
    preprocess(_code, options) {
      if (options.includeExplanation !== true && options.includeExplanation !== 'scopeName')
        throw new Error('`transformerRemoveComments` requires `includeExplanation` to be set to `true` or `\'scopeName\'`')
    },
    tokens(tokens) {
      const result: ThemedToken[][] = []
      for (const line of tokens) {
        const filteredLine: ThemedToken[] = []
        let hasRemovedComment = false

        let i = 0
        while (i < line.length) {
          if (!isCommentToken(line[i])) {
            filteredLine.push(line[i])
            i++
            continue
          }

          const commentTokens: ThemedToken[] = []
          while (i < line.length && isCommentToken(line[i])) {
            const token = line[i]
            const explanations = token.explanation!
            if (commentTokens.length > 0 && !isCommentExplanation(explanations[0]))
              break

            const isClosingDelimiter = commentTokens.length > 0
              ? isCommentDelimiterExplanation(explanations[explanations.length - 1])
              : explanations.length > 1
                && isCommentDelimiterExplanation(explanations[0])
                && isCommentDelimiterExplanation(explanations[explanations.length - 1])

            commentTokens.push(token)
            i++

            if (isClosingDelimiter || !isCommentExplanation(explanations[explanations.length - 1]))
              break
          }

          if (!shouldRemove) {
            hasRemovedComment = true
            continue
          }

          const commentContent = getCommentContent(commentTokens)

          if (shouldRemove(commentContent, commentTokens)) {
            hasRemovedComment = true
          }
          else {
            filteredLine.push(...commentTokens)
          }
        }

        if (removeEmptyLines && hasRemovedComment) {
          const isAllWhitespace = filteredLine.every(token => !token.content.trim())
          if (isAllWhitespace)
            continue
        }

        result.push(filteredLine)
      }
      return result
    },
  }
}
