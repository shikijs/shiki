/**
 * This file is the core of the @shikijs/twoslash package,
 * Decoupled from twoslash's implementation and allowing to introduce custom implementation or cache system.
 */
import type { Awaitable, ShikiTransformer, ShikiTransformerContextMeta } from '@shikijs/types'
import type { Element, ElementContent, Text } from 'hast'
import type { TwoslashAsyncInstance, TwoslashExecuteOptions, TwoslashGenericFunction } from 'twoslash'

import type { ModuleResolutionKind } from 'typescript'
import type {
  ShikiTransformerTwoslashAsync,
  TransformerTwoslashOptions,
  TransformerTwoslashOptionsAsync,
  TwoslashRenderer,
  TwoslashShikiFunction,
  TwoslashShikiFunctionAsync,
  TwoslashShikiReturn,
} from './types'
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
type _CacheableTwoslashShikiFunction = (code: string, lang?: string, options?: TwoslashExecuteOptions, meta?: ShikiTransformerContextMeta) => TwoslashShikiReturn
type _CacheableTwoslashShikiFunctionAsync = (code: string, lang?: string, options?: TwoslashExecuteOptions, meta?: ShikiTransformerContextMeta) => Awaitable<TwoslashShikiReturn>

export function defaultTwoslashOptions(): TwoslashExecuteOptions {
  return {
    customTags: ['annotate', 'log', 'warn', 'error'],
    compilerOptions: {
      moduleResolution: 100 satisfies ModuleResolutionKind.Bundler,
    },
  }
}

function createTwoslashTransformerBase(
  options: Omit<TransformerTwoslashOptions, 'twoslasher'>,
  defaultRenderer?: TwoslashRenderer,
): {
  twoslashOptions: NonNullable<TransformerTwoslashOptions['twoslashOptions']>
  langAlias: Record<string, string>
  onTwoslashError: NonNullable<TransformerTwoslashOptions['onTwoslashError']>
  map: WeakMap<ShikiTransformerContextMeta, TwoslashShikiReturn>
  filter: NonNullable<TransformerTwoslashOptions['filter']>
  includes: TwoslashIncludesManager
  typesCache: TransformerTwoslashOptions['typesCache']
  sharedHooks: Pick<ShikiTransformer, 'tokens' | 'pre' | 'code'>
} {
  const {
    langs = ['ts', 'tsx'],
    twoslashOptions = defaultTwoslashOptions(),
    langAlias = {
      typescript: 'ts',
      json5: 'json',
      yml: 'yaml',
    },
    explicitTrigger = false,
    disableTriggers = ['notwoslash', 'no-twoslash'],
    renderer = defaultRenderer,
    throws = true,
    includesMap = new Map(),
    typesCache,
  } = options

  const onTwoslashError: NonNullable<TransformerTwoslashOptions['onTwoslashError']> = options.onTwoslashError || (
    throws
      ? (error) => {
          throw error
        }
      : () => {}
  )
  const onShikiError: NonNullable<TransformerTwoslashOptions['onShikiError']> = options.onShikiError || (
    throws
      ? (error) => {
          throw error
        }
      : () => {}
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

  const sharedHooks: Pick<ShikiTransformer, 'tokens' | 'pre' | 'code'> = {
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

  return {
    twoslashOptions,
    langAlias,
    onTwoslashError,
    map,
    filter,
    includes,
    typesCache,
    sharedHooks,
  }
}

export function createTransformerFactory(
  defaultTwoslasher: TwoslashShikiFunction | TwoslashGenericFunction,
  defaultRenderer?: TwoslashRenderer,
) {
  return function transformerTwoslash(options: TransformerTwoslashOptions = {}): ShikiTransformer {
    const twoslasher = options.twoslasher ?? defaultTwoslasher
    const {
      twoslashOptions,
      langAlias,
      onTwoslashError,
      map,
      filter,
      includes,
      typesCache,
      sharedHooks,
    } = createTwoslashTransformerBase(options, defaultRenderer)

    let _twoslasher = twoslasher

    if (typesCache) {
      _twoslasher = ((code: string, lang?: string, options?: TwoslashExecuteOptions, meta?: ShikiTransformerContextMeta): TwoslashShikiReturn => {
        const preprocessed = typesCache?.preprocess?.(code, lang, options, meta)
        if (preprocessed !== undefined)
          code = preprocessed

        let twoslash = typesCache?.read(code, lang, options, meta)
        if (!twoslash) {
          twoslash = (twoslasher as TwoslashShikiFunction)(code, lang, options)
          typesCache?.write(code, twoslash, lang, options, meta)
        }
        return twoslash
      }) satisfies _CacheableTwoslashShikiFunction & TwoslashShikiFunction & TwoslashGenericFunction

      typesCache.init?.()
    }

    return {
      preprocess(code) {
        let lang = this.options.lang
        if (lang in langAlias)
          lang = langAlias[this.options.lang]

        if (filter(lang, code, this.options, this)) {
          try {
            const codeWithIncludes = includes.applyInclude(code)

            const include = parseIncludeMeta(this.options.meta?.__raw)

            if (include)
              includes.add(include, codeWithIncludes)

            const twoslash = (_twoslasher as _CacheableTwoslashShikiFunction)(codeWithIncludes, lang, twoslashOptions, this.meta)
            map.set(this.meta, twoslash)
            this.meta.twoslash = twoslash
            this.options.lang = twoslash.meta?.extension || lang
            return twoslash.code
          }
          catch (error) {
            const result = onTwoslashError(error, code, lang, this.options)
            if (typeof result === 'string')
              return result
          }
        }
      },
      ...sharedHooks,
    }
  }
}

/**
 * Create a factory for async Twoslash Shiki transformers (supporting TypeScript 7+ async language servers).
 *
 * When the returned transformer uses `defaultTwoslasher` (i.e. no `options.twoslasher` override is passed),
 * calling `.close()` or `await using` closes `defaultTwoslasher` if it defines a `.close()` method.
 * When `options.twoslasher` is passed, the caller retains ownership and `.close()` is a no-op.
 */
export function createTransformerFactoryAsync(
  defaultTwoslasher: TwoslashShikiFunctionAsync | TwoslashAsyncInstance | TwoslashGenericFunction,
  defaultRenderer?: TwoslashRenderer,
) {
  return function transformerTwoslashAsync(options: TransformerTwoslashOptionsAsync = {}): ShikiTransformerTwoslashAsync {
    const ownsTwoslasher = !options.twoslasher
    const twoslasher = options.twoslasher ?? defaultTwoslasher
    const {
      twoslashOptions,
      langAlias,
      onTwoslashError,
      map,
      filter,
      includes,
      typesCache,
      sharedHooks,
    } = createTwoslashTransformerBase(options, defaultRenderer)

    let _twoslasher: _CacheableTwoslashShikiFunctionAsync = twoslasher as _CacheableTwoslashShikiFunctionAsync

    if (typesCache) {
      const baseTwoslasher = twoslasher as TwoslashShikiFunctionAsync
      _twoslasher = async (code: string, lang?: string, options?: TwoslashExecuteOptions, meta?: ShikiTransformerContextMeta): Promise<TwoslashShikiReturn> => {
        const preprocessed = typesCache.preprocess?.(code, lang, options, meta)
        if (preprocessed !== undefined)
          code = preprocessed

        let twoslash = typesCache.read(code, lang, options, meta)
        if (!twoslash) {
          twoslash = await baseTwoslasher(code, lang, options)
          typesCache.write(code, twoslash, lang, options, meta)
        }
        return twoslash
      }

      typesCache.init?.()
    }

    let closePromise: Promise<void> | undefined
    const close = (): Promise<void> => {
      if (!ownsTwoslasher)
        return Promise.resolve()
      const closable = defaultTwoslasher as { close?: () => Promise<void> }
      if (typeof closable.close !== 'function')
        return Promise.resolve()
      closePromise ||= closable.close()
      return closePromise
    }

    return {
      async preprocess(code) {
        let lang = this.options.lang
        if (lang in langAlias)
          lang = langAlias[this.options.lang]

        if (filter(lang, code, this.options, this)) {
          try {
            const codeWithIncludes = includes.applyInclude(code)

            const include = parseIncludeMeta(this.options.meta?.__raw)

            if (include)
              includes.add(include, codeWithIncludes)

            const twoslash = await _twoslasher(codeWithIncludes, lang, twoslashOptions, this.meta)
            map.set(this.meta, twoslash)
            this.meta.twoslash = twoslash
            this.options.lang = twoslash.meta?.extension || lang
            return twoslash.code
          }
          catch (error) {
            const result = onTwoslashError(error, code, lang, this.options)
            if (typeof result === 'string')
              return result
          }
        }
      },
      ...sharedHooks,
      close,
      [Symbol.asyncDispose]: close,
    }
  }
}

function getTokenString(token: ElementContent): string {
  if ('value' in token)
    return token.value
  return token.children?.map(getTokenString).join('') || ''
}
