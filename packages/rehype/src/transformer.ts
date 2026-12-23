import type {
  CodeToHastOptions,
  CodeToHastOptionsAsync,
  HighlighterGeneric,
} from '@shikijs/types'
import type { Element, Root } from 'hast'
import type { Transformer } from 'unified'
import type { RehypeShikiHandler } from './handlers'
import type { RehypeShikiCoreOptions } from './types'
import { isSpecialLang } from 'shiki/core'
import { SKIP, visit } from 'unist-util-visit'
import { InlineCodeHandlers, PreHandler } from './handlers'

const languagePrefix = 'language-'

export type RehypeShikiHighlighter = Pick<HighlighterGeneric<any, any>, 'codeToHast' | 'getLoadedLanguages' | 'loadLanguage'>
  & Partial<Pick<HighlighterGeneric<any, any>, 'codeToHastAsync'>>

function isAsyncFunction(fn: unknown): boolean {
  return Object.prototype.toString.call(fn) === '[object AsyncFunction]'
}

export function createRehypeShikiTransformer(
  highlighter: RehypeShikiHighlighter,
  options: RehypeShikiCoreOptions,
  forceAsync = false,
): Transformer<Root, Root> {
  const {
    addLanguageClass = false,
    parseMetaString,
    cache,
    defaultLanguage,
    fallbackLanguage,
    onError,
    onFallback,
    stripEndNewline = true,
    inline = false,
    lazy = false,
    ...rest
  } = options

  const useAsync = forceAsync || lazy || (options.transformers?.some(t => isAsyncFunction(t.preprocess)) ?? false)

  function prepareHighlight(
    lang: string,
    code: string,
    metaString: string,
    meta: Record<string, unknown>,
  ): {
    cacheKey: string
    cachedValue: Root | undefined
    code: string
    codeOptions: CodeToHastOptionsAsync
  } {
    const cacheKey = JSON.stringify([lang, metaString, code])
    const cachedValue = cache?.get(cacheKey)

    const codeOptions: CodeToHastOptionsAsync = {
      ...rest,
      lang,
      meta: {
        ...rest.meta,
        ...meta,
        __raw: metaString,
      },
    }

    if (addLanguageClass) {
      // always construct a new array, avoid adding the transformer repeatedly
      codeOptions.transformers = [
        ...codeOptions.transformers ?? [],
        {
          name: 'rehype-shiki:code-language-class',
          code(node) {
            this.addClassToHast(node, `${languagePrefix}${lang}`)
            return node
          },
        },
      ]
    }

    if (stripEndNewline && code.endsWith('\n'))
      code = code.slice(0, -1)

    return {
      cacheKey,
      cachedValue,
      code,
      codeOptions,
    }
  }

  function highlight(
    lang: string,
    code: string,
    metaString: string = '',
    meta: Record<string, unknown> = {},
  ): Root | undefined {
    const prepared = prepareHighlight(lang, code, metaString, meta)
    if (prepared.cachedValue)
      return prepared.cachedValue

    try {
      const fragment = highlighter.codeToHast(prepared.code, prepared.codeOptions as CodeToHastOptions)
      cache?.set(prepared.cacheKey, fragment)
      return fragment
    }
    catch (error) {
      if (onError)
        onError(error)
      else
        throw error
    }
  }

  async function highlightAsync(
    lang: string,
    code: string,
    metaString: string = '',
    meta: Record<string, unknown> = {},
  ): Promise<Root | undefined> {
    const prepared = prepareHighlight(lang, code, metaString, meta)
    if (prepared.cachedValue)
      return prepared.cachedValue

    try {
      const fragment = highlighter.codeToHastAsync
        ? await highlighter.codeToHastAsync(prepared.code, prepared.codeOptions)
        : highlighter.codeToHast(prepared.code, prepared.codeOptions as CodeToHastOptions)
      cache?.set(prepared.cacheKey, fragment)
      return fragment
    }
    catch (error) {
      if (onError)
        onError(error)
      else
        throw error
    }
  }

  function applyFragment(
    fragment: Root | undefined,
    type: 'inline' | 'pre',
    node: Element,
    parent: Element | Root,
  ): number {
    if (!fragment)
      return 1

    if (type === 'inline') {
      const head = fragment.children[0]
      if (head?.type === 'element' && head.tagName === 'pre') {
        head.tagName = 'span'
      }
    }

    const currentIndex = parent.children.indexOf(node)
    if (currentIndex === -1)
      return 1

    parent.children.splice(currentIndex, 1, ...fragment.children as any)
    return fragment.children.length
  }

  return (tree) => {
    // use this queue when lazy loading or async transformers are used
    const queue: Promise<void>[] = []

    visit(tree, 'element', (node, index, parent) => {
      let handler: RehypeShikiHandler | undefined

      // needed for hast node replacement
      if (!parent || index == null)
        return

      if (node.tagName === 'pre') {
        handler = PreHandler
      }
      else if (node.tagName === 'code' && inline) {
        handler = InlineCodeHandlers[inline]
      }
      else {
        return
      }

      const parsed = handler(tree, node)
      if (!parsed)
        return

      let lang: string | undefined
      let lazyLoad = false

      if (!parsed.lang) {
        lang = defaultLanguage
      }
      else if (highlighter.getLoadedLanguages().includes(parsed.lang) || isSpecialLang(parsed.lang)) {
        lang = parsed.lang
      }
      else if (lazy) {
        lazyLoad = true
        lang = parsed.lang
      }
      else if (fallbackLanguage) {
        onFallback?.({ requestedLanguage: parsed.lang, fallbackLanguage })
        lang = fallbackLanguage
      }

      if (!lang)
        return

      const meta = parsed.meta
        ? parseMetaString?.(parsed.meta, node, tree)
        : undefined

      if (lazyLoad || useAsync) {
        const targetLangInitial = lang
        queue.push((async () => {
          let targetLang = targetLangInitial
          if (lazyLoad) {
            try {
              await highlighter.loadLanguage(targetLangInitial)
            }
            catch (error) {
              if (fallbackLanguage) {
                onFallback?.({ requestedLanguage: targetLangInitial, fallbackLanguage })
                targetLang = fallbackLanguage
              }
              else if (onError) {
                onError(error)
                return
              }
              else {
                throw error
              }
            }
          }

          const fragment = await highlightAsync(targetLang, parsed.code, parsed.meta, meta ?? {})
          applyFragment(fragment, parsed.type, node, parent)
        })())
      }
      else {
        const fragment = highlight(lang, parsed.code, parsed.meta, meta ?? {})
        const inserted = applyFragment(fragment, parsed.type, node, parent)
        return [SKIP, index + inserted]
      }

      // don't visit processed nodes
      return SKIP
    })

    if (queue.length > 0)
      return Promise.all(queue).then(() => {})
  }
}
