import type { ShikiTransformer } from '@shikijs/types'
import type { CreateTwoslashOptions } from 'twoslash'
import type { ModuleResolutionKind } from 'typescript'
import type { RendererRichOptions, TransformerTwoslashOptions } from './core'
import { createTwoslasher, createTwoslasherAsync } from 'twoslash'
import ts from 'typescript'
import { createTransformerFactory, rendererRich } from './core'

export * from './core'

export interface TransformerTwoslashIndexOptions extends TransformerTwoslashOptions, Pick<CreateTwoslashOptions, 'cache' | 'tsModule' | 'tsPackageDirectory'> {
  /**
   * Options for the default rich renderer.
   *
   * Available when no custom renderer is provided.
   */
  rendererRich?: RendererRichOptions
}

/**
 * Factory function to create a Shiki transformer for twoslash integrations.
 */
export function transformerTwoslash(options: TransformerTwoslashIndexOptions = {}): ShikiTransformer {
  const twoslashOptions: CreateTwoslashOptions = {
    cache: options.cache,
    compilerOptions: {
      moduleResolution: 100 satisfies ModuleResolutionKind.Bundler,
    },
  }

  // tsModule and tsPackageDirectory are create-time options that must reach
  // createTwoslasher directly. They can be set at the top level or inside
  // twoslashOptions; top level takes precedence.
  const tsModule = options.tsModule || options.twoslashOptions?.tsModule
  const tsPackageDirectory = options.tsPackageDirectory || options.twoslashOptions?.tsPackageDirectory

  // Only include when defined, passing `undefined` explicitly overrides the default
  // TypeScript module that twoslash sets internally, causing an immediate crash.
  if (tsModule) {
    twoslashOptions.tsModule = tsModule
  }
  if (tsPackageDirectory) {
    twoslashOptions.tsPackageDirectory = tsPackageDirectory
  }

  const effectiveTsModule = tsModule || twoslashOptions.tsModule || ts
  const isAsyncTs = Number(effectiveTsModule.versionMajorMinor?.split('.')[0] || 0) >= 7

  return createTransformerFactory(
    isAsyncTs
      ? createTwoslasherAsync(twoslashOptions)
      : createTwoslasher(twoslashOptions),
    rendererRich(options.rendererRich),
  )(options)
}
