import type { Root } from 'hast'
import type { Transformer } from 'unified'
import type { RehypeShikiHighlighter } from './transformer'
import type { RehypeShikiCoreOptions } from './types'
import { createRehypeShikiTransformer } from './transformer'

export * from './types'

function rehypeShikiFromHighlighter(
  highlighter: RehypeShikiHighlighter,
  options: RehypeShikiCoreOptions,
): Transformer<Root, Root> {
  return createRehypeShikiTransformer(highlighter, options)
}

export default rehypeShikiFromHighlighter
