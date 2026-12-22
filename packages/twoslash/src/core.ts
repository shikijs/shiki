/**
 * This file is the core of the @shikijs/twoslash package,
 * Decoupled from twoslash's implementation and allowing to introduce custom implementation or cache system.
 */
import type { ShikiTransformer, ShikiTransformerContextMeta } from '@shikijs/types'
import type { Element, ElementContent, Text } from 'hast'
import type { TwoslashExecuteOptions, TwoslashGenericFunction } from 'twoslash'

import type { ModuleResolutionKind } from 'typescript'
import type { TransformerTwoslashOptions, TwoslashRenderer, TwoslashShikiFunction, TwoslashShikiReturn } from './types'
import { splitTokens } from '@shikijs/core'
import { ShikiTwoslashError } from './error'
import { parseIncludeMeta, TwoslashIncludesManager } from './includes'

export * from './error'
export * from './icons'
export * from './renderer-classic'
export * from './renderer-rich'
export * from './types'

const RE_TWOSLASH = /\btwoslash\b/

// internal
type _CacheableTwoslashShikiFunction = (code: string, lang?: string, options?: TwoslashExecuteOptions, meta?: ShikiTransformerContextMeta) => TwoslashShikiReturn | Promise<TwoslashShikiReturn>

export function defaultTwoslashOptions(): TwoslashExecuteOptions {
  return {
    customTags: ['annotate', 'log', 'warn', 'error'],
    compilerOptions: {
      moduleResolution: 100 satisfies ModuleResolutionKind.Bundler,
    },
  }
}

export function createTransformerFactory(
  defaultTwoslasher: TwoslashShikiFunction | TwoslashGenericFunction,
  defaultRenderer?: TwoslashRenderer,
) {
  return function transformerTwoslash(options: TransformerTwoslashOptions = {}): ShikiTransformer {
    const {
      langs = ['ts', 'tsx'],
      twoslashOptions = defaultTwoslashOptions(),
      langAlias = {
        typescript: 'ts',
        json5: 'json',
        yml: 'yaml',
      },
      twoslasher = defaultTwoslasher,
      explicitTrigger = false,
      disableTriggers = ['notwoslash', 'no-twoslash'],
      renderer = defaultRenderer,
      throws = true,
      includesMap = new Map(),
      typesCache,
    } = options

    const onTwoslashError = options.onTwoslashError || (
      throws
        ? (error) => {
            throw error
          }
        : () => false
    )
    const onShikiError = options.onShikiError || (
      throws
        ? (error) => {
            throw error
          }
        : () => false
    )

    const trigger = explicitTrigger instanceof RegExp
      ? explicitTrigger
      : RE_TWOSLASH

    if (!renderer)
      throw new ShikiTwoslashError('Missing renderer')

    const map = new WeakMap<ShikiTransformerContextMeta, TwoslashShikiReturn>()

    const {
      filter = (lang, _, options) => {
        return langs.includes(lang)
          && (!explicitTrigger || trigger.test(options.meta?.__raw || ''))
          && !disableTriggers.some(i => typeof i === 'string'
            ? options.meta?.__raw?.includes(i)
            : i.test(options.meta?.__raw || ''))
      },
    } = options

    const includes = new TwoslashIncludesManager(includesMap)
    const isThenable = (value: any): value is Promise<any> => value && typeof value.then === 'function'

    let _twoslasher: _CacheableTwoslashShikiFunction | TwoslashGenericFunction = twoslasher

    if (typesCache) {
      _twoslasher = ((code: string, lang?: string, options?: TwoslashExecuteOptions, meta?: ShikiTransformerContextMeta): TwoslashShikiReturn | Promise<TwoslashShikiReturn> => {
        const run = (code2: string): TwoslashShikiReturn | Promise<TwoslashShikiReturn> => {
          let twoslash = typesCache?.read(code2, lang, options, meta)
          if (!twoslash) {
            const result = (twoslasher as TwoslashShikiFunction)(code2, lang, options)
            if (isThenable(result)) {
              return result.then((twoslash2) => {
                typesCache?.write(code2, twoslash2, lang, options, meta)
                return twoslash2
              })
            }
            twoslash = result
            typesCache?.write(code2, twoslash, lang, options, meta)
          }
          return twoslash
        }

        const preprocessed = typesCache?.preprocess?.(code, lang, options, meta)
        if (isThenable(preprocessed)) {
          return preprocessed.then(preprocessed2 => run(preprocessed2 !== undefined
            ? preprocessed2
            : code))
        }
        if (preprocessed !== undefined)
          code = preprocessed

        return run(code)
      }) as _CacheableTwoslashShikiFunction & TwoslashShikiFunction & TwoslashGenericFunction

      typesCache.init?.()
    }

    return {
      preprocess(code) {
        let lang = this.options.lang
        if (lang in langAlias)
          lang = langAlias[this.options.lang]

        if (filter(lang, code, this.options, this)) {
          const meta = this.meta
          const contextOptions = this.options

          const complete = (twoslash: TwoslashShikiReturn): string => {
            map.set(meta, twoslash)
            meta.twoslash = twoslash
            contextOptions.lang = twoslash.meta?.extension || lang
            return twoslash.code
          }

          const handleError = (error: unknown): string | undefined => {
            const result = onTwoslashError(error, code, lang, contextOptions)
            if (typeof result === 'string')
              return result
          }

          try {
            const codeWithIncludes = includes.applyInclude(code)

            const include = parseIncludeMeta(contextOptions.meta?.__raw)

            if (include)
              includes.add(include, codeWithIncludes)

            const result = (_twoslasher as _CacheableTwoslashShikiFunction)(codeWithIncludes, lang, twoslashOptions, meta)
            if (isThenable(result))
              return result.then(complete, handleError)
            return complete(result)
          }
          catch (error) {
            return handleError(error)
          }
        }
      },
      tokens(tokens) {
        const twoslash = map.get(this.meta)
        if (!twoslash)
          return

        // Break tokens at the boundaries of twoslash nodes
        return splitTokens(
          tokens,
          twoslash.nodes.flatMap(i =>
            [
              'hover',
              'error',
              'query',
              'highlight',
              'completion',
            ].includes(i.type)
              ? [i.start, i.start + i.length]
              : [],
          ),
        )
      },
      pre(pre) {
        const twoslash = map.get(this.meta)
        if (!twoslash)
          return
        this.addClassToHast(pre, 'twoslash lsp')
      },
      code(codeEl) {
        const twoslash = map.get(this.meta)
        if (!twoslash)
          return

        const insertAfterLine = (line: number, nodes: ElementContent[]): void => {
          if (!nodes.length)
            return
          let index: number
          if (line >= this.lines.length) {
            index = codeEl.children.length
          }
          else {
            const lineEl = this.lines[line]
            index = codeEl.children.indexOf(lineEl)
            if (index === -1) {
              onShikiError(new ShikiTwoslashError(`Cannot find line ${line} in code element`), this.source, this.options.lang)
              return
            }
          }

          // If there is a newline after this line, remove it because we have the error element take place.
          const nodeAfter = codeEl.children[index + 1]
          if (nodeAfter && nodeAfter.type === 'text' && nodeAfter.value === '\n')
            codeEl.children.splice(index + 1, 1)
          codeEl.children.splice(index + 1, 0, ...nodes)
        }

        // Build a map of tokens to their line and character position
        const tokensMap: [line: number, charStart: number, charEnd: number, token: Element | Text][] = []
        this.lines.forEach((lineEl, line) => {
          let index = 0
          for (const token of lineEl.children.flatMap(i => i.type === 'element'
            ? i.children || []
            : []) as (Text | Element)[]) {
            if ('value' in token && typeof token.value === 'string') {
              tokensMap.push([
                line,
                index,
                index + token.value.length,
                token,
              ])
              index += token.value.length
            }
          }
        })

        // Find tokens are in range of a node, it can may multiple tokens.
        const locateTextTokens = (
          line: number,
          character: number,
          length: number,
        ): (Element | Text)[] => {
          const start = character
          const end = character + length
          // When the length is 0 (completion), we find the token that contains it
          if (length === 0) {
            return tokensMap
              .filter(([l, s, e]) => l === line && s < start && start <= e)
              .map(i => i[3])
          }
          // Otherwise we find the tokens that are completely inside the range
          // Because we did the breakpoints earlier, we can safely assume that there will be no across-boundary tokens
          return tokensMap
            .filter(([l, s, e]) => l === line && (start <= s && s < end) && (start < e && e <= end))
            .map(i => i[3])
        }

        const tokensSkipHover = new Set<Element | Text>()
        const actionsHovers: (() => void)[] = []
        const actionsHighlights: (() => void)[] = []

        for (const node of twoslash.nodes) {
          if (node.type === 'tag') {
            if (renderer.lineCustomTag)
              insertAfterLine(node.line, renderer.lineCustomTag.call(this, node))
            continue
          }

          const tokens = locateTextTokens(node.line, node.character, node.length)

          // Errors may land past EOF (TS 1005 for an unclosed paren) with no matching tokens
          if (!tokens.length && !(node.type === 'error' && (renderer.nodesError || renderer.lineError))) {
            onShikiError(new ShikiTwoslashError(`Cannot find tokens for node: ${JSON.stringify(node)}`), this.source, this.options.lang)
            continue
          }

          // Wrap tokens with new elements, all tokens has to be in the same line
          const wrapTokens = (fn: (children: ElementContent[]) => ElementContent[]): void => {
            let line = this.lines[node.line]
            let start = node.character
            let end = node.character + node.length

            if (!line) {
              // Clamp past-EOF errors onto the last rendered line
              line = this.lines[this.lines.length - 1]
              if (!line)
                return
              start = Number.POSITIVE_INFINITY
              end = start
            }

            let charIndex = 0
            let itemStart = line.children.length
            let itemEnd = 0

            line.children.forEach((token, index) => {
              if (charIndex >= start && index < itemStart)
                itemStart = index
              if ((charIndex <= end) && index > itemEnd)
                itemEnd = index
              charIndex += getTokenString(token).length
            })

            if (charIndex <= end)
              itemEnd = line.children.length

            const targets = line.children.slice(itemStart, itemEnd)
            const length = targets.length
            line.children.splice(itemStart, length, ...fn(targets))
          }

          switch (node.type) {
            case 'error': {
              if (renderer.nodeError) {
                tokens.forEach((token) => {
                  tokensSkipHover.add(token)
                  const clone = { ...token }
                  Object.assign(token, renderer.nodeError!.call(this, node, clone))
                })
              }
              if (renderer.nodesError) {
                tokens.forEach((token) => {
                  tokensSkipHover.add(token)
                })
                actionsHighlights.push(() => {
                  wrapTokens(targets => renderer.nodesError?.call(this, node, targets) || targets)
                })
              }
              if (renderer.lineError)
                insertAfterLine(node.line, renderer.lineError.call(this, node))
              break
            }
            case 'query': {
              const token = tokens[0]
              if (token && renderer.nodeQuery) {
                tokensSkipHover.add(token)
                const clone = { ...token }
                Object.assign(token, renderer.nodeQuery!.call(this, node, clone))
              }
              if (renderer.lineQuery)
                insertAfterLine(node.line, renderer.lineQuery.call(this, node, token))
              break
            }
            case 'completion': {
              if (renderer.nodeCompletion) {
                tokens.forEach((token) => {
                  tokensSkipHover.add(token)
                  const clone = { ...token }
                  Object.assign(token, renderer.nodeCompletion!.call(this, node, clone))
                })
              }
              if (renderer.lineCompletion)
                insertAfterLine(node.line, renderer.lineCompletion.call(this, node))
              break
            }
            case 'highlight': {
              if (renderer.nodesHighlight) {
                actionsHighlights.push(() => {
                  wrapTokens(targets => renderer.nodesHighlight?.call(this, node, targets) || targets)
                })
              }
              break
            }
            case 'hover': {
              // Hover will be handled after all other nodes are processed
              if (renderer.nodeStaticInfo) {
                actionsHovers.push(() => {
                  tokens.forEach((token) => {
                    if (tokensSkipHover.has(token))
                      return
                    // Already hovered, don't hover again
                    tokensSkipHover.add(token)
                    const clone = { ...token }
                    Object.assign(token, renderer.nodeStaticInfo.call(this, node, clone))
                  })
                })
              }
              break
            }
            default: {
              onShikiError(new ShikiTwoslashError(`Unknown node type: ${(node as any)?.type}`), this.source, this.options.lang)
            }
          }
        }

        actionsHovers.forEach(i => i())
        actionsHighlights.forEach(i => i())
      },
    }
  }
}

function getTokenString(token: ElementContent): string {
  if ('value' in token)
    return token.value
  return token.children?.map(getTokenString).join('') || ''
}
