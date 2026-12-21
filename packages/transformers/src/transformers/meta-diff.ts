import type { ShikiTransformer } from '@shikijs/types'
import { transformerMetaMap } from './meta-map'

export interface TransformerMetaDiffOptions {
  /**
   * Class for added lines
   *
   * @default 'diff add'
   */
  classLineAdd?: string
  /**
   * Class for removed lines
   *
   * @default 'diff remove'
   */
  classLineRemove?: string
  /**
   * Class added to the `<pre>` element when the current code has diff
   *
   * @default 'has-diff'
   */
  classActivePre?: string
  /**
   * Class added to the `<code>` element when the current code has diff
   */
  classActiveCode?: string
  /**
   * Interpret line numbers as 0-indexed
   *
   * @default false
   */
  zeroIndexed?: boolean
}

/**
 * Use `add={1,3-5}` and `remove={2}` in the code snippet meta to mark added and removed lines.
 */
export function transformerMetaDiff(
  options: TransformerMetaDiffOptions = {},
): ShikiTransformer {
  const {
    classLineAdd = 'diff add',
    classLineRemove = 'diff remove',
    classActivePre = 'has-diff',
    classActiveCode,
    zeroIndexed,
  } = options

  return transformerMetaMap(
    {
      classMap: {
        add: classLineAdd,
        remove: classLineRemove,
      },
      classActivePre,
      classActiveCode,
      zeroIndexed,
    },
    '@shikijs/transformers:meta-diff',
  )
}
