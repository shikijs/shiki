import type {
  CodeToHastOptions,
  CodeToHastOptionsAsync,
  ShikiPrimitive,
  ThemedToken,
} from '@shikijs/types'
import type { ElementContent, Root, RootContent } from 'hast'

import { ShikiError } from '@shikijs/types'
import { toHtml } from 'hast-util-to-html'

import { getTransformers } from './_get-transformers'
import {
  getTokenStyleString,
  mergeAdjacentStyledTokens,
  mergeWhitespaceTokens,
  splitWhitespaceTokens,
} from './_internal'
import { codeToHast, codeToHastAsync, createTransformerContext, isThenable } from './code-to-hast'
import { codeToTokens } from './code-to-tokens'

export const hastToHtml = toHtml

/**
 * Matches `hast-util-to-html`'s exact text escaping (`subset: ['<', '&']`).
 */
function escapeHtmlText(str: string): string {
  const len = str.length
  let i = 0
  // Fast scan: return original string untouched if no '&' (38) or '<' (60)
  for (; i < len; i++) {
    const c = str.charCodeAt(i)
    if (c === 38 || c === 60)
      break
  }
  if (i === len)
    return str

  let out = str.slice(0, i)
  let last = i
  for (; i < len; i++) {
    const c = str.charCodeAt(i)
    if (c === 38) {
      if (last < i)
        out += str.slice(last, i)
      out += '&#x26;'
      last = i + 1
    }
    else if (c === 60) {
      if (last < i)
        out += str.slice(last, i)
      out += '&#x3C;'
      last = i + 1
    }
  }
  if (last < len)
    out += str.slice(last)
  return out
}

/**
 * Matches `hast-util-to-html`'s exact double-quoted attribute escaping (`['\0', '"', '&', "'", '`']`).
 */
function escapeHtmlAttr(str: string): string {
  const len = str.length
  let i = 0
  for (; i < len; i++) {
    const c = str.charCodeAt(i)
    if (c === 0 || c === 34 || c === 38 || c === 39 || c === 96)
      break
  }
  if (i === len)
    return str

  let out = str.slice(0, i)
  let last = i
  for (; i < len; i++) {
    const c = str.charCodeAt(i)
    let esc: string | undefined
    if (c === 34)
      esc = '&#x22;'
    else if (c === 38)
      esc = '&#x26;'
    else if (c === 39)
      esc = '&#x27;'
    else if (c === 96)
      esc = '&#x60;'
    else if (c === 0)
      esc = '&#x0;'
    if (esc) {
      if (last < i)
        out += str.slice(last, i)
      out += esc
      last = i + 1
    }
  }
  if (last < len)
    out += str.slice(last)
  return out
}

const STANDARD_ELEMENTS = new Set([
  'pre',
  'code',
  'span',
  'div',
  'a',
  'p',
  'mark',
  'del',
  'ins',
  'sup',
  'sub',
  'b',
  'i',
  'em',
  'strong',
  'small',
  'u',
  's',
  'kbd',
  'samp',
  'var',
  'table',
  'thead',
  'tbody',
  'tr',
  'td',
  'th',
  'ul',
  'ol',
  'li',
  'button',
])

const SIMPLE_ATTR_NAME_RE = /^[a-z][a-z0-9-]*$/

/**
 * Fast HAST-to-HTML serializer for standard Shiki HAST trees.
 * Returns `null` if any non-standard node, tag, or property is encountered so the caller
 * falls back to `hast-util-to-html` with 100% compatibility.
 */
function tryFastHastToHtml(root: Root): string | null {
  let out = ''

  function serializeNode(node: RootContent | ElementContent): boolean {
    if (node.type === 'text') {
      out += escapeHtmlText(node.value)
      return true
    }
    if (node.type !== 'element')
      return false

    const tag = node.tagName
    if (tag === 'br') {
      const props = node.properties
      if (props && Object.keys(props).length > 0)
        return false
      if (node.children.length > 0)
        return false
      out += '<br>'
      return true
    }

    if (!STANDARD_ELEMENTS.has(tag))
      return false

    out += `<${tag}`
    const props = node.properties
    if (props) {
      for (const rawKey in props) {
        const val = props[rawKey]
        if (val === undefined || val === null || val === false)
          continue
        let attrName: string
        if (rawKey === 'className' || rawKey === 'class') {
          attrName = 'class'
        }
        else if (rawKey === 'tabIndex' || rawKey === 'tabindex') {
          attrName = 'tabindex'
        }
        else if (rawKey === 'style' || rawKey === 'id' || rawKey === 'title' || rawKey === 'href' || rawKey === 'role' || rawKey === 'lang' || rawKey === 'dir') {
          attrName = rawKey
        }
        else if (rawKey.startsWith('data-') || rawKey.startsWith('aria-')) {
          if (!SIMPLE_ATTR_NAME_RE.test(rawKey))
            return false
          attrName = rawKey
        }
        else {
          return false
        }

        if (typeof val === 'string') {
          out += ` ${attrName}="${escapeHtmlAttr(val)}"`
        }
        else if (typeof val === 'number') {
          if (Number.isNaN(val))
            continue
          out += ` ${attrName}="${val}"`
        }
        else if (Array.isArray(val)) {
          if (attrName !== 'class')
            return false
          let joined = ''
          for (let i = 0; i < val.length; i++) {
            const item = val[i]
            if (typeof item !== 'string' && typeof item !== 'number')
              return false
            joined = i === 0
              ? String(item)
              : `${joined} ${item}`
          }
          out += ` ${attrName}="${escapeHtmlAttr(joined)}"`
        }
        else {
          return false
        }
      }
    }
    out += '>'

    const children = node.children
    for (let i = 0, len = children.length; i < len; i++) {
      if (!serializeNode(children[i]))
        return false
    }

    out += `</${tag}>`
    return true
  }

  const children = root.children
  for (let i = 0, len = children.length; i < len; i++) {
    if (!serializeNode(children[i]))
      return null
  }
  return out
}

function hasPublicMeta(meta?: Record<string, any>): boolean {
  if (!meta)
    return false
  for (const key in meta) {
    if (!key.startsWith('_'))
      return true
  }
  return false
}

function renderTokensToHtmlDirect(
  tokens: ThemedToken[][],
  bg: string | undefined,
  fg: string | undefined,
  themeName: string | undefined,
  rootStyle: string | false | undefined,
  options: CodeToHastOptions | CodeToHastOptionsAsync,
): string | null {
  const {
    structure = 'classic',
    tabindex = '0',
  } = options

  const isClassic = structure === 'classic'
  const isInline = structure === 'inline'
  if (!isClassic && !isInline)
    return null

  let out = ''
  if (isClassic) {
    out = `<pre class="shiki ${escapeHtmlAttr(themeName || '')}"`
    if (rootStyle !== false) {
      const styleVal = rootStyle ?? `background-color:${bg};color:${fg}`
      out += ` style="${escapeHtmlAttr(styleVal)}"`
    }
    if (tabindex !== false && tabindex != null) {
      out += ` tabindex="${escapeHtmlAttr(tabindex.toString())}"`
    }
    out += '><code>'
  }

  for (let li = 0, lineCount = tokens.length; li < lineCount; li++) {
    if (li > 0)
      out += isClassic ? '\n' : '<br>'

    if (isClassic)
      out += '<span class="line">'

    const line = tokens[li]
    for (let ti = 0, tokLen = line.length; ti < tokLen; ti++) {
      const token = line[ti]
      if (token.htmlAttrs)
        return null
      const style = getTokenStyleString(token)
      if (style) {
        out += `<span style="${escapeHtmlAttr(style)}">${escapeHtmlText(token.content)}</span>`
      }
      else {
        out += `<span>${escapeHtmlText(token.content)}</span>`
      }
    }

    if (isClassic)
      out += '</span>'
  }

  if (isClassic)
    out += '</code></pre>'

  return out
}

function tryCodeToHtmlFastPath(
  primitive: ShikiPrimitive,
  code: string,
  options: CodeToHastOptions | CodeToHastOptionsAsync,
): string | null {
  // Fast path: when no custom transformers, decorations, or public meta attributes are used,
  // emit HTML directly from tokens without building a HAST tree or invoking hast-util-to-html.
  if (
    (!options.transformers || options.transformers.length === 0)
    && (!options.decorations || options.decorations.length === 0)
    && !hasPublicMeta(options.meta)
  ) {
    let {
      tokens,
      fg,
      bg,
      themeName,
      rootStyle,
    } = codeToTokens(primitive, code, options)

    const {
      mergeWhitespaces = true,
      mergeSameStyleTokens = false,
    } = options

    if (mergeWhitespaces === true)
      tokens = mergeWhitespaceTokens(tokens)
    else if (mergeWhitespaces === 'never')
      tokens = splitWhitespaceTokens(tokens)

    if (mergeSameStyleTokens)
      tokens = mergeAdjacentStyledTokens(tokens)

    const effectiveRootStyle = options.rootStyle === false
      ? false
      : options.rootStyle ?? rootStyle

    return renderTokensToHtmlDirect(tokens, bg, fg, themeName, effectiveRootStyle, options)
  }

  return null
}

/**
 * Get highlighted code in HTML.
 */
export function codeToHtml(
  primitive: ShikiPrimitive,
  code: string,
  options: CodeToHastOptions,
): string {
  const direct = tryCodeToHtmlFastPath(primitive, code, options)
  if (direct !== null)
    return direct

  const context = createTransformerContext(primitive, options)
  const hast = codeToHast(primitive, code, options, context)
  let result = tryFastHastToHtml(hast) ?? hastToHtml(hast)

  const transformers = getTransformers(options)
  for (let i = 0; i < transformers.length; i++) {
    const fn = transformers[i].postprocess
    if (fn) {
      const next = fn.call(context, result, options)
      if (isThenable(next))
        throw new ShikiError('Async transformer hook `postprocess` cannot be used in synchronous `codeToHtml`. Use `codeToHtmlAsync` instead.')
      result = next || result
    }
  }

  return result
}

/**
 * Get highlighted code in HTML asynchronously, supporting async transformers.
 */
export async function codeToHtmlAsync(
  primitive: ShikiPrimitive,
  code: string,
  options: CodeToHastOptionsAsync,
): Promise<string> {
  const direct = tryCodeToHtmlFastPath(primitive, code, options)
  if (direct !== null)
    return direct

  const context = createTransformerContext(primitive, options)
  const hast = await codeToHastAsync(primitive, code, options, context)
  let result = tryFastHastToHtml(hast) ?? hastToHtml(hast)

  const transformers = getTransformers(options)
  for (let i = 0; i < transformers.length; i++) {
    const fn = transformers[i].postprocess
    if (fn)
      result = (await fn.call(context, result, options as CodeToHastOptions)) || result
  }

  return result
}
