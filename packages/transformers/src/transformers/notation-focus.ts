import type { ShikiTransformer } from '@shikijs/types'
import type { NotationTransformerOptions } from '../shared/notation-transformer'
import { transformerNotationMap } from './notation-map'

export interface TransformerNotationFocusOptions extends NotationTransformerOptions {
  /**
   * Class for focused lines
   */
  classActiveLine?: string
  /**
   * Class added to the root element when the code has focused lines
   */
  classActivePre?: string
  /**
   * Class added to the <code> element when the code has focused lines
   */
  classActiveCode?: string
}

/**
 * Allow using `[!code focus]` notation in code to mark focused lines.
 */
export function transformerNotationFocus(
  options: TransformerNotationFocusOptions = {},
): ShikiTransformer {
  const {
    classActiveLine = 'focused',
    classActivePre = 'has-focused',
    classActiveCode,
  } = options

  return transformerNotationMap(
    {
      classMap: {
        focus: classActiveLine,
      },
      classActivePre,
      classActiveCode,
      matchAlgorithm: options.matchAlgorithm,
      removeEmptyLines: options.removeEmptyLines,
    },
    '@shikijs/transformers:notation-focus',
  )
}
