import type { ShikiTransformer } from '@shikijs/types'
import { transformerMetaMap } from './meta-map'

export interface TransformerMetaFocusOptions {
  /**
   * Class for focused lines
   *
   * @default 'focused'
   */
  classActiveLine?: string
  /**
   * Class added to the `<pre>` element when the code has focused lines
   *
   * @default 'has-focused'
   */
  classActivePre?: string
  /**
   * Class added to the `<code>` element when the code has focused lines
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
 * Use `focus={1,3-5}` in the code snippet meta to mark focused lines.
 */
export function transformerMetaFocus(
  options: TransformerMetaFocusOptions = {},
): ShikiTransformer {
  const {
    classActiveLine = 'focused',
    classActivePre = 'has-focused',
    classActiveCode,
    zeroIndexed,
  } = options

  return transformerMetaMap(
    {
      classMap: {
        focus: classActiveLine,
      },
      classActivePre,
      classActiveCode,
      zeroIndexed,
    },
    '@shikijs/transformers:meta-focus',
  )
}
