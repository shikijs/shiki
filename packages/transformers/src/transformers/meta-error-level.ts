import type { ShikiTransformer } from '@shikijs/types'
import { transformerMetaMap } from './meta-map'

export interface TransformerMetaErrorLevelOptions {
  /**
   * Map of meta keys to CSS class name(s) applied to matched lines.
   *
   * @default { error: ['highlighted', 'error'], warning: ['highlighted', 'warning'], info: ['highlighted', 'info'] }
   */
  classMap?: Record<string, string | string[]>
  /**
   * Class added to the `<pre>` element when the current code has error-level lines
   *
   * @default 'has-highlighted'
   */
  classActivePre?: string
  /**
   * Class added to the `<code>` element when the current code has error-level lines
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
 * Use `error={1,3-5}`, `warning={2}`, and `info={4}` in the code snippet meta to mark error-level lines.
 */
export function transformerMetaErrorLevel(
  options: TransformerMetaErrorLevelOptions = {},
): ShikiTransformer {
  const {
    classMap = {
      error: ['highlighted', 'error'],
      warning: ['highlighted', 'warning'],
      info: ['highlighted', 'info'],
    },
    classActivePre = 'has-highlighted',
    classActiveCode,
    zeroIndexed,
  } = options

  return transformerMetaMap(
    {
      classMap,
      classActivePre,
      classActiveCode,
      zeroIndexed,
    },
    '@shikijs/transformers:meta-error-level',
  )
}
