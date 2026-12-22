import type { DecorationItem, ShikiTransformer } from '@shikijs/types'
import { defaultCollections } from './inlay-iconify-collections'

export { defaultCollections }

const RE_ESCAPE_SPECIAL = /[.*+?^${}()|[\]\\]/g

function escapeRegExp(str: string): string {
  return str.replace(RE_ESCAPE_SPECIAL, '\\$&')
}

export interface ParsedIconName {
  /**
   * The Iconify collection, e.g. `simple-icons` for `i-simple-icons-github`
   */
  collection: string
  /**
   * The icon name within the collection, e.g. `github` for `i-simple-icons-github`
   */
  icon: string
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
   * With an empty prefix, only the `collection:icon` form is matched, as
   * `collection-icon` is ambiguous with regular words and class names (e.g. `ps-4`).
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
   * @param parsed The collection and icon parsed from the name
   */
  getElementProps?: (name: string, parsed: ParsedIconName) => Record<string, string> | undefined | null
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
  /**
   * Set when the regex has a `collection` named group.
   */
  collection?: string
  /**
   * Set when the regex has an `icon` named group.
   */
  icon?: string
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

  const sortedPrefix = prefix
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)
    .map(escapeRegExp)
  const sortedCollections = [...collections]
    .sort((a, b) => b.length - a.length)
    .map(escapeRegExp)
    .join('|')

  const hasEmptyPrefix = prefix.includes('')

  let regex: RegExp | null = null
  if (sortedCollections) {
    if (sortedPrefix.length) {
      // Without a prefix, require a colon followed by a valid icon name to avoid backtracking
      if (hasEmptyPrefix)
        sortedPrefix.push(`(?=(?:${sortedCollections}):[-\\w.]+\\b)`)
      regex = new RegExp(
        `\\b(?:${sortedPrefix.join('|')})(?<collection>${sortedCollections})[:-](?<icon>[-\\w.]+)\\b`,
        'g',
      )
    }
    else if (hasEmptyPrefix) {
      regex = new RegExp(
        `\\b(?<collection>${sortedCollections}):(?<icon>[-\\w.]+)\\b`,
        'g',
      )
    }
  }

  return {
    name: '@shikijs/transformers:inlay-iconify',
    preprocess(code) {
      if (!regex)
        return

      const usages = detectIconUsage(code, regex)
      const decorations: DecorationItem[] = []

      for (const usage of usages) {
        const properties = getElementProps(usage.name, {
          collection: usage.collection!,
          icon: usage.icon!,
        })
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
    const usage: IconUsage = { start, end, name }
    if (match.groups?.collection !== undefined)
      usage.collection = match.groups.collection
    if (match.groups?.icon !== undefined)
      usage.icon = match.groups.icon
    usages.push(usage)
  }

  return usages
}
