import type {
  CodeToHastOptions,
  HighlighterGeneric,
} from '@shikijs/types'
import type { Root } from 'hast'
import type { Transformer } from 'unified'
import type { RehypeShikiHandler } from './handlers'
import type { RehypeShikiCoreOptions } from './types'
import { isSpecialLang } from 'shiki/core'
import { SKIP, visit } from 'unist-util-visit'
import { InlineCodeHandlers, PreHandler } from './handlers'

export * from './types'

const languagePrefix = 'language-'

function rehypeShikiFromHighlighter(
  highlighter: Pick<HighlighterGeneric<any, any>, 'codeToHast' | 'getLoadedLanguages' | 'loadLanguage'>,
  options: RehypeShikiCoreOptions,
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

  function highlight(
    lang: string,
    code: string,
    metaString: string = '',
    meta: Record<string, unknown> = {},
  ): Root | undefined {
    const cacheKey = JSON.stringify([lang, metaString, code])
    const cachedValue = cache?.get(cacheKey)

    if (cachedValue) {
      return cachedValue
    }

    const codeOptions: CodeToHastOptions = {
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

    try {
      const fragment = highlighter.codeToHast(code, codeOptions)
      cache?.set(cacheKey, fragment)
      return fragment
    }
    catch (error) {
      if (onError)
        onError(error)
      else
        throw error
    }
  }

  return (tree) => {
    // use this queue if lazy is enabled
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

      const processNode = (targetLang: string): number => {
        const fragment = highlight(targetLang, parsed.code, parsed.meta, meta ?? {})
        if (!fragment)
          return 1

        if (parsed.type === 'inline') {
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

      if (lazyLoad) {
        try {
          // passed language is checked in sync, promise `.catch()` wouldn't work
          queue.push(
            highlighter.loadLanguage(lang)
              .then(() => {
                processNode(lang)
              })
              .catch((error) => {
                if (fallbackLanguage) {
                  onFallback?.({ requestedLanguage: lang, fallbackLanguage })
                  processNode(fallbackLanguage)
                }
                else if (onError) {
                  onError(error)
                }
                else {
                  throw error
                }
              }),
          )
        }
        catch (error) {
          if (fallbackLanguage) {
            onFallback?.({ requestedLanguage: lang, fallbackLanguage })
            const inserted = processNode(fallbackLanguage)
            return [SKIP, index + inserted]
          }
          else if (onError) {
            onError(error)
          }
          else {
            throw error
          }
        }
      }
      else {
        const inserted = processNode(lang)
        return [SKIP, index + inserted]
      }

      // don't visit processed nodes
      return SKIP
    })

    if (queue.length > 0) {
      async function run(): Promise<void> {
        await Promise.all(queue)
      }

      return run()
    }
  }
}

export default rehypeShikiFromHighlighter
