import type { HighlighterGeneric, Position } from '@shikijs/types'
import { splitLines } from '@shikijs/primitive'

const RE_LANG_ATTR = /:?lang=["']([^"']+)["']/g
const RE_CODE_FENCE = /(?:```|~~~)([\w-]+)/g
const RE_LATEX_BEGIN = /\\begin\{([\w-]+)\}/g
const RE_SCRIPT_LANG = /<script\s+(?:type|lang)=["']([^"']+)["']/gi
// Matches a YAML/frontmatter block delimited by `---` at the very start of
// the document, e.g.:
// ---
// foo: bar
// ---
const RE_FRONTMATTER = /^\s*---\r?\n[\s\S]*?\r?\n---(?:\r?\n|\s*$)/
const RE_TOML_FRONTMATTER = /^\s*\+\+\+\r?\n[\s\S]*?\r?\n\+\+\+(?:\r?\n|\s*$)/
const RE_SVELTE_COMPONENT_DOC = /<!--\s*@component\b/
const RE_PUG_FILTER = /^[ \t]*:(sass|scss|stylus|coffee)(?=[(\s]|$)/gm
const RE_HAML_FILTER = /^[ \t]*:(sass|coffee|markdown)(?=\s|$)/gm
const RE_ASCIIDOC_SOURCE = /^\[source,\s*([^\s,\]]+)(?=[,\]\s])/gm
const RE_LATEX_MINTED = /\\begin\{(?:minted|pyglist)\}(?:\[[^\][]*\])?\{\s*([^\s{}]+)\s*\}/g
const RE_LATEX_LSTLISTING = /\\begin\{lstlisting\}\[[^\][]*\blanguage\s*=\s*(?:\{\s*)?([^\s,{}\]]+)/gi

/**
 * Creates a converter between index and position in a code block.
 *
 * Overflow/underflow are unchecked.
 */
export function createPositionConverter(code: string): {
  lines: string[]
  indexToPos: (index: number) => Position
  posToIndex: (line: number, character: number) => number
} {
  const split = splitLines(code, true)
  const len = split.length
  const lines: string[] = []
  const offsets = new Int32Array(len)
  for (let i = 0; i < len; i++) {
    lines[i] = split[i][0]
    offsets[i] = split[i][1]
  }

  function indexToPos(index: number): Position {
    if (index === code.length) {
      return {
        line: lines.length - 1,
        character: lines.at(-1)!.length,
      }
    }

    // Find the last line that starts at or before the index.
    let low = 0
    let high = lines.length - 1
    while (low < high) {
      const mid = (low + high + 1) >>> 1
      if (offsets[mid] <= index)
        low = mid
      else
        high = mid - 1
    }
    return { line: low, character: index - offsets[low] }
  }

  function posToIndex(line: number, character: number): number {
    return offsets[line] + character
  }

  return {
    lines,
    indexToPos,
    posToIndex,
  }
}

/**
 * Guess embedded languages from given code and highlighter.
 *
 * When highlighter is provided, only bundled languages will be included.
 *
 * @param code - The code string to analyze
 * @param lang - The primary language of the code
 * @param highlighter - Optional highlighter instance to validate languages
 * @returns Array of detected language identifiers
 *
 * @example
 * ```ts
 * // Detects 'javascript' from Vue SFC
 * guessEmbeddedLanguages('<script lang="javascript">', undefined)
 *
 * // Detects 'python' from markdown code block
 * guessEmbeddedLanguages('```python\nprint("hi")\n```', undefined)
 * ```
 */
export function guessEmbeddedLanguages(
  code: string,
  lang: string | undefined,
  highlighter?: HighlighterGeneric<any, any>,
): string[] {
  const langs = new Set<string>()

  let resolvedLang = lang
  if (resolvedLang && highlighter) {
    const aliased = highlighter.resolveLangAlias(resolvedLang)
    if (typeof aliased === 'string')
      resolvedLang = aliased
    const loaded = highlighter.getLoadedLanguages()
    const lookup = loaded.includes(resolvedLang)
      ? resolvedLang
      : loaded.includes(resolvedLang.toLowerCase())
        ? resolvedLang.toLowerCase()
        : undefined
    if (lookup)
      resolvedLang = highlighter.getLanguage(lookup).name
  }
  resolvedLang = resolvedLang?.toLowerCase()

  // For HTML code blocks like Vue SFC, support both single and double quotes
  // Matches: lang="js", lang='ts', :lang="typescript", etc.
  // Allow spaces around the language name
  for (const match of code.matchAll(RE_LANG_ATTR)) {
    const detected = match[1].toLowerCase().trim()
    if (detected)
      langs.add(detected)
  }

  // For markdown code blocks, support both ``` and ~~~ fences
  // Matches: ```typescript, ~~~javascript, etc.
  for (const match of code.matchAll(RE_CODE_FENCE)) {
    const detected = match[1].toLowerCase().trim()
    if (detected)
      langs.add(detected)
  }

  // For LaTeX environments
  // Matches: \begin{equation}, \begin{align}, etc.
  for (const match of code.matchAll(RE_LATEX_BEGIN)) {
    const detected = match[1].toLowerCase().trim()
    if (detected)
      langs.add(detected)
  }

  // For script tags in HTML/Vue
  // Matches: <script type="text/javascript">, <script lang="ts">, etc.
  // Allow spaces around the language name
  for (const match of code.matchAll(RE_SCRIPT_LANG)) {
    // Extract language from MIME types like 'text/javascript' or 'application/typescript'
    const fullType = match[1].toLowerCase().trim()
    const detected = fullType.includes('/')
      ? fullType.split('/').pop()
      : fullType
    if (detected)
      langs.add(detected)
  }

  // For frontmatter blocks (commonly found in markdown files)
  // Matches: ---\nfoo: bar\n---
  // Frontmatter is most commonly YAML (or JSON, which is a subset of YAML),
  // so loading the YAML grammar is enough to cover both cases.
  if (RE_FRONTMATTER.test(code))
    langs.add('yaml')

  switch (resolvedLang) {
    case 'mdx': {
      langs.add('tsx')
      if (RE_TOML_FRONTMATTER.test(code))
        langs.add('toml')
      break
    }
    case 'svelte': {
      if (RE_SVELTE_COMPONENT_DOC.test(code))
        langs.add('markdown')
      break
    }
    case 'pug':
    case 'jade': {
      for (const match of code.matchAll(RE_PUG_FILTER))
        langs.add(match[1].toLowerCase())
      break
    }
    case 'haml': {
      langs.add('ruby')
      for (const match of code.matchAll(RE_HAML_FILTER))
        langs.add(match[1].toLowerCase())
      break
    }
    case 'asciidoc':
    case 'adoc': {
      for (const match of code.matchAll(RE_ASCIIDOC_SOURCE))
        langs.add(match[1].toLowerCase())
      break
    }
    case 'latex': {
      for (const match of code.matchAll(RE_LATEX_MINTED))
        langs.add(match[1].toLowerCase())
      for (const match of code.matchAll(RE_LATEX_LSTLISTING))
        langs.add(match[1].toLowerCase())
      break
    }
  }

  if (!highlighter)
    return [...langs]

  // Only include known languages
  const bundle = highlighter.getBundledLanguages()
  const resolved = new Set<string>()
  for (const l of langs) {
    if (!l)
      continue
    const target = highlighter.resolveLangAlias(l)
    if (typeof target === 'string' && Object.hasOwn(bundle, target) && bundle[target])
      resolved.add(target)
  }
  return [...resolved]
}
