import type { ShikiTransformer, ShikiTransformerAsync } from '@shikijs/types'
import { transformerDecorations } from '../transformer-decorations'

const builtInTransformers: ShikiTransformer[] = [
  /* @__PURE__ */
  transformerDecorations(),
]

export function getTransformers<T extends ShikiTransformer | ShikiTransformerAsync = ShikiTransformer>(
  options: { transformers?: T[] | undefined },
): (ShikiTransformer | T)[] {
  const userTransformers = options.transformers
  if (!userTransformers || userTransformers.length === 0)
    return builtInTransformers
  const transformers = sortTransformersByEnforcement(userTransformers)
  return [
    ...transformers.pre,
    ...builtInTransformers,
    ...transformers.normal,
    ...transformers.post,
  ]
}

function sortTransformersByEnforcement<T extends ShikiTransformer | ShikiTransformerAsync>(transformers: T[]): {
  pre: T[]
  post: T[]
  normal: T[]
} {
  const pre: T[] = []
  const post: T[] = []
  const normal: T[] = []

  for (const transformer of transformers) {
    switch (transformer.enforce) {
      case 'pre':
        pre.push(transformer)
        break
      case 'post':
        post.push(transformer)
        break
      default:
        normal.push(transformer)
    }
  }

  return { pre, post, normal }
}
