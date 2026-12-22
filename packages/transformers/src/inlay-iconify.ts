import type { DecorationItem, ShikiTransformer } from '@shikijs/types'
import { defaultCollections } from './inlay-iconify-collections'

export { defaultCollections }

const RE_ESCAPE_SPECIAL = /[.*+?^${}()|[\]\\]/g

function escapeRegExp(str: string): string {
  return str.replace(RE_ESCAPE_SPECIAL, '\\$&')
}

export interface TransformerInlayIconifyOptions {
  /**
   * Additional class to be added to the inlay element.
   * Ignored when `getElementProps` is provided.
   *
   * @default 'shiki-inlay-iconify'
   */
  class?: string | string[]
  /**
   * The prefix of the icon name.
   *
   * @default ['i-', '']
   */
  prefix?: readonly string[]
  /**
   * The tag name of the inlay element.
   *
   * @default 'span'
   */
  elementTag?: string
  /**
   * Custom function to get the element props (`class`, `style`, etc) for the inlay element.
   * Returns `undefined` or `null` to skip the inlay element.
   *
   * @param name The icon name, raw
   */
  getElementProps?: (name: string) => Record<string, string> | undefined | null
  /**
   * The collections to be matched.
   *
   * By default, it uses all collections from `@iconify/collections`.
   */
  collections?: readonly string[]
}

export interface IconUsage {
  start: number
  end: number
  name: string
}

/**
 * Render inline Iconify icon previews before matched icon names in code blocks.
 */
export function transformerInlayIconify(
  options: TransformerInlayIconifyOptions = {},
): ShikiTransformer {
  const {
    class: classes = 'shiki-inlay-iconify',
    elementTag = 'span',
    prefix = ['i-', ''],
    collections = defaultCollections,
  } = options
  const extraClasses = typeof classes === 'string'
    ? [classes]
    : classes
  const getElementProps = options.getElementProps ?? (name => ({
    class: [name, ...extraClasses].join(' '),
  }))

  const sortedPrefix = [...prefix]
    .sort((a, b) => b.length - a.length)
    .map(escapeRegExp)
  const sortedCollections = [...collections]
    .sort((a, b) => b.length - a.length)
    .map(escapeRegExp)

  const regex = sortedCollections.length
    ? new RegExp(
        `\\b(?:${sortedPrefix.join('|')})(?:${sortedCollections.join('|')})[:-][-\\w.]+\\b`,
        'g',
      )
    : null

  return {
    name: '@shikijs/transformers:inlay-iconify',
    preprocess(code) {
      if (!regex)
        return

      const usages = detectIconUsage(code, regex)
      const decorations: DecorationItem[] = []

      for (const usage of usages) {
        const properties = getElementProps(usage.name)
        if (!properties)
          continue
        decorations.push({
          start: usage.start,
          end: usage.end,
          alwaysWrap: true,
          transform: (el) => {
            el.children = [
              {
                type: 'element',
                tagName: elementTag,
                properties,
                children: [],
              },
              ...el.children,
            ]
          },
        })
      }

      if (decorations.length) {
        this.options.decorations ||= []
        this.options.decorations.push(...decorations)
      }
    },
  }
}

export function detectIconUsage(code: string, regex: RegExp): IconUsage[] {
  const usages: IconUsage[] = []

  for (const match of code.matchAll(regex)) {
    const name = match[0]
    const start = match.index
    const end = start + name.length
    usages.push({ start, end, name })
  }

  return usages
}
