import type {
  CodeToHastOptions,
  CodeToHastOptionsAsync,
  CodeToHastRenderOptions,
  CodeToHastRenderOptionsAsync,
  GrammarState,
  ShikiPrimitive,
  ShikiTransformer,
  ShikiTransformerAsync,
  ShikiTransformerContext,
  ShikiTransformerContextCommon,
  ShikiTransformerContextSource,
  ThemedToken,
} from '@shikijs/types'
import type {
  Element,
  Root,
  Text,
} from 'hast'

import { getLastGrammarStateFromMap, setLastGrammarStateToMap } from '@shikijs/primitive'
import { ShikiError } from '@shikijs/types'
import { addClassToHast } from '../utils'
import { getTransformers } from './_get-transformers'
import {
  getTokenStyleString,
  mergeAdjacentStyledTokens,
  mergeWhitespaceTokens,
  splitWhitespaceTokens,
} from './_internal'
import { codeToTokens } from './code-to-tokens'

export function isThenable(value: unknown): value is PromiseLike<unknown> {
  return value != null && (typeof value === 'object' || typeof value === 'function') && typeof (value as PromiseLike<unknown>).then === 'function'
}

export function createTransformerContext(
  primitive: ShikiPrimitive,
  options: CodeToHastOptions | CodeToHastOptionsAsync,
): ShikiTransformerContextCommon {
  return {
    meta: {},
    options: options as CodeToHastOptions,
    codeToHast: (_code, _options) => codeToHast(primitive, _code, _options),
    codeToTokens: (_code, _options) => codeToTokens(primitive, _code, _options),
  }
}

function finalizeCodeToHast(
  primitive: ShikiPrimitive,
  input: string,
  options: CodeToHastOptions | CodeToHastOptionsAsync,
  transformers: (ShikiTransformer | ShikiTransformerAsync)[],
  transformerContext: ShikiTransformerContextCommon,
): Root {
  let {
    tokens,
    fg,
    bg,
    themeName,
    rootStyle,
    grammarState,
  } = codeToTokens(primitive, input, options)

  const {
    mergeWhitespaces = true,
    mergeSameStyleTokens = false,
  } = options

  if (mergeWhitespaces === true)
    tokens = mergeWhitespaceTokens(tokens)
  else if (mergeWhitespaces === 'never')
    tokens = splitWhitespaceTokens(tokens)

  if (mergeSameStyleTokens) {
    tokens = mergeAdjacentStyledTokens(tokens)
  }

  const contextSource: ShikiTransformerContextSource = {
    ...transformerContext,
    get source() {
      return input
    },
  }

  for (let i = 0; i < transformers.length; i++) {
    const fn = transformers[i].tokens
    if (fn)
      tokens = fn.call(contextSource, tokens) || tokens
  }

  return tokensToHast(
    tokens,
    {
      ...options,
      fg,
      bg,
      themeName,
      rootStyle: options.rootStyle === false
        ? false
        : options.rootStyle ?? rootStyle,
    },
    contextSource,
    grammarState,
  )
}

export function codeToHast(
  primitive: ShikiPrimitive,
  code: string,
  options: CodeToHastOptions,
  transformerContext: ShikiTransformerContextCommon = createTransformerContext(primitive, options),
): Root {
  const transformers = getTransformers(options)
  let input = code

  for (let i = 0; i < transformers.length; i++) {
    const fn = transformers[i].preprocess
    if (fn) {
      const result = fn.call(transformerContext, input, options)
      if (isThenable(result))
        throw new ShikiError('Async transformer hook `preprocess` cannot be used in synchronous `codeToHast`. Use `codeToHastAsync` or `codeToHtmlAsync` instead.')
      input = result || input
    }
  }

  return finalizeCodeToHast(primitive, input, options, transformers, transformerContext)
}

export async function codeToHastAsync(
  primitive: ShikiPrimitive,
  code: string,
  options: CodeToHastOptionsAsync,
  transformerContext: ShikiTransformerContextCommon = createTransformerContext(primitive, options),
): Promise<Root> {
  const transformers = getTransformers(options)
  let input = code

  for (let i = 0; i < transformers.length; i++) {
    const fn = transformers[i].preprocess
    if (fn)
      input = (await fn.call(transformerContext, input, options as CodeToHastOptions)) || input
  }

  return finalizeCodeToHast(primitive, input, options, transformers, transformerContext)
}

export function tokensToHast(
  tokens: ThemedToken[][],
  options: CodeToHastRenderOptions | CodeToHastRenderOptionsAsync,
  transformerContext: ShikiTransformerContextSource,
  grammarState: GrammarState | undefined = getLastGrammarStateFromMap(tokens),
): Root {
  const transformers = getTransformers(options)
  const tLen = transformers.length

  let hasSpanHook = false
  let hasLineHook = false
  let hasCodeHook = false
  let hasPreHook = false
  let hasRootHook = false
  for (let i = 0; i < tLen; i++) {
    const t = transformers[i]
    if (t.span)
      hasSpanHook = true
    if (t.line)
      hasLineHook = true
    if (t.code)
      hasCodeHook = true
    if (t.pre)
      hasPreHook = true
    if (t.root)
      hasRootHook = true
  }

  const lines: (Element | Text)[] = []
  const root: Root = {
    type: 'root',
    children: [],
  }

  const {
    structure = 'classic',
    tabindex = '0',
  } = options

  const properties: Element['properties'] = {
    class: `shiki ${options.themeName || ''}`,
  }

  if (options.rootStyle !== false) {
    if (options.rootStyle != null)
      properties.style = options.rootStyle
    else
      properties.style = `background-color:${options.bg};color:${options.fg}`
  }

  if (tabindex !== false && tabindex != null)
    properties.tabindex = tabindex.toString()

  if (options.meta) {
    for (const [key, value] of Object.entries(options.meta)) {
      if (!key.startsWith('_'))
        properties[key] = value
    }
  }

  let preNode: Element = {
    type: 'element',
    tagName: 'pre',
    properties,
    children: [],
    data: options.data as any,
  }

  let codeNode: Element = {
    type: 'element',
    tagName: 'code',
    properties: {},
    children: lines,
  }

  const lineNodes: Element[] = []

  const context: ShikiTransformerContext = {
    ...transformerContext,
    structure,
    addClassToHast,
    get source() {
      return transformerContext.source
    },
    get tokens() {
      return tokens
    },
    get options() {
      return options as CodeToHastRenderOptions
    },
    get root() {
      return root
    },
    get pre() {
      return preNode
    },
    get code() {
      return codeNode
    },
    get lines() {
      return lineNodes
    },
  }

  const isClassic = structure === 'classic'
  const isInline = structure === 'inline'

  for (let idx = 0, lineCount = tokens.length; idx < lineCount; idx++) {
    const line = tokens[idx]
    if (idx) {
      if (isInline) {
        root.children.push({
          type: 'element',
          tagName: 'br',
          properties: {},
          children: [],
        })
      }
      else if (isClassic) {
        lines.push({ type: 'text', value: '\n' })
      }
    }

    let lineNode: Element = {
      type: 'element',
      tagName: 'span',
      properties: { class: 'line' },
      children: [],
    }

    let col = 0
    const lineChildren = lineNode.children

    for (let ti = 0, tokLen = line.length; ti < tokLen; ti++) {
      const token = line[ti]
      const tokenProps: Element['properties'] = token.htmlAttrs
        ? { ...token.htmlAttrs }
        : {}
      const style = getTokenStyleString(token)
      if (style)
        tokenProps.style = style

      let tokenNode: Element = {
        type: 'element',
        tagName: 'span',
        properties: tokenProps,
        children: [
          { type: 'text', value: token.content },
        ],
      }

      if (hasSpanHook) {
        for (let i = 0; i < tLen; i++) {
          const fn = transformers[i].span
          if (fn)
            tokenNode = fn.call(context, tokenNode, idx + 1, col, lineNode, token) || tokenNode
        }
      }

      if (isInline)
        root.children.push(tokenNode)
      else if (isClassic)
        lineChildren.push(tokenNode)
      col += token.content.length
    }

    if (isClassic) {
      if (hasLineHook) {
        for (let i = 0; i < tLen; i++) {
          const fn = transformers[i].line
          if (fn)
            lineNode = fn.call(context, lineNode, idx + 1) || lineNode
        }
      }

      lineNodes.push(lineNode)
      lines.push(lineNode)
    }
    else if (isInline) {
      lineNodes.push(lineNode)
    }
  }

  if (isClassic) {
    if (hasCodeHook) {
      for (let i = 0; i < tLen; i++) {
        const fn = transformers[i].code
        if (fn)
          codeNode = fn.call(context, codeNode) || codeNode
      }
    }

    preNode.children.push(codeNode)

    if (hasPreHook) {
      for (let i = 0; i < tLen; i++) {
        const fn = transformers[i].pre
        if (fn)
          preNode = fn.call(context, preNode) || preNode
      }
    }

    root.children.push(preNode)
  }
  else if (isInline) {
    const syntheticLines: Element[] = []
    let currentLine: Element = {
      type: 'element',
      tagName: 'span',
      properties: { class: 'line' },
      children: [],
    }

    for (const child of root.children) {
      if (child.type === 'element' && child.tagName === 'br') {
        syntheticLines.push(currentLine)
        currentLine = {
          type: 'element',
          tagName: 'span',
          properties: { class: 'line' },
          children: [],
        }
      }
      else if (child.type === 'element' || child.type === 'text') {
        currentLine.children.push(child)
      }
    }
    syntheticLines.push(currentLine)

    const syntheticCode: Element = {
      type: 'element',
      tagName: 'code',
      properties: {},
      children: syntheticLines,
    }

    let transformedCode = syntheticCode
    if (hasCodeHook) {
      for (let i = 0; i < tLen; i++) {
        const fn = transformers[i].code
        if (fn)
          transformedCode = fn.call(context, transformedCode) || transformedCode
      }
    }

    root.children = []
    for (let i = 0; i < transformedCode.children.length; i++) {
      if (i > 0) {
        root.children.push({
          type: 'element',
          tagName: 'br',
          properties: {},
          children: [],
        })
      }

      const line = transformedCode.children[i]
      if (line.type === 'element')
        root.children.push(...line.children)
    }
  }

  let result = root
  if (hasRootHook) {
    for (let i = 0; i < tLen; i++) {
      const fn = transformers[i].root
      if (fn)
        result = fn.call(context, result) || result
    }
  }

  if (grammarState)
    setLastGrammarStateToMap(result, grammarState)

  return result
}
