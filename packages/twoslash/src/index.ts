import type { ShikiTransformer } from '@shikijs/types'
import type { CreateTwoslashOptions } from 'twoslash'
import type { ModuleResolutionKind } from 'typescript'
import type {
  RendererRichOptions,
  ShikiTransformerTwoslashAsync,
  TransformerTwoslashOptions,
  TransformerTwoslashOptionsAsync,
} from './core'
import { createTwoslasher, createTwoslasherAsync } from 'twoslash'
import { createTransformerFactory, createTransformerFactoryAsync, rendererRich, ShikiTwoslashError } from './core'

export * from './core'

export interface TransformerTwoslashIndexOptions extends TransformerTwoslashOptions, Pick<CreateTwoslashOptions, 'cache' | 'tsModule' | 'tsPackageDirectory'> {
  /**
   * Options for the default rich renderer.
   *
   * Available when no custom renderer is provided.
   */
  rendererRich?: RendererRichOptions
}

export interface TransformerTwoslashAsyncIndexOptions
  extends TransformerTwoslashOptionsAsync, Pick<TransformerTwoslashIndexOptions, 'cache' | 'tsModule' | 'tsPackageDirectory' | 'rendererRich'> {
}

function resolveCreateTwoslashOptions(
  options: Pick<TransformerTwoslashIndexOptions, 'cache' | 'tsModule' | 'tsPackageDirectory' | 'twoslashOptions'>,
): CreateTwoslashOptions {
  const twoslashOptions: CreateTwoslashOptions = {
    cache: options.cache,
    compilerOptions: {
      moduleResolution: 100 satisfies ModuleResolutionKind.Bundler,
    },
  }

  // tsModule is a create-time option that must reach createTwoslasher directly.
  // It can be set at the top level or inside twoslashOptions; top level takes precedence.
  const tsModule = options.tsModule || options.twoslashOptions?.tsModule

  // Only include when defined, passing `undefined` explicitly overrides the default
  // TypeScript module that twoslash sets internally, causing an immediate crash.
  if (tsModule) {
    twoslashOptions.tsModule = tsModule
  }

  const tsPackageDirectory = options.tsPackageDirectory || options.twoslashOptions?.tsPackageDirectory
  if (tsPackageDirectory) {
    twoslashOptions.tsPackageDirectory = tsPackageDirectory
  }

  return twoslashOptions
}

/**
 * Factory function to create a synchronous Shiki transformer for twoslash integrations.
 *
 * For TypeScript 7+, use `transformerTwoslashAsync` with `codeToHtmlAsync` / `codeToHastAsync`.
 */
export function transformerTwoslash(options: TransformerTwoslashIndexOptions = {}): ShikiTransformer {
  const twoslashOptions = resolveCreateTwoslashOptions(options)

  let defaultTwoslasher = options.twoslasher
  if (!defaultTwoslasher) {
    try {
      defaultTwoslasher = createTwoslasher(twoslashOptions)
    }
    catch (error) {
      if (error instanceof Error && error.message.includes('not supported by the synchronous API')) {
        throw new ShikiTwoslashError(
          `${error.message}\nUse \`transformerTwoslashAsync\` with \`codeToHtmlAsync\` / \`codeToHastAsync\` instead.`,
          { cause: error },
        )
      }
      throw error
    }
  }

  return createTransformerFactory(
    defaultTwoslasher,
    rendererRich(options.rendererRich),
  )(options)
}

/**
 * Factory function to create an async Shiki transformer for twoslash integrations (supporting TypeScript 7+).
 *
 * Call `await transformer.close()` (or use `await using transformer = transformerTwoslashAsync(...)`) when done
 * to stop the underlying TypeScript language server. If you pass a custom `twoslasher`, you retain ownership
 * and `.close()` will not close it.
 */
export function transformerTwoslashAsync(options: TransformerTwoslashAsyncIndexOptions = {}): ShikiTransformerTwoslashAsync {
  const defaultTwoslasher = options.twoslasher
    ?? createTwoslasherAsync(resolveCreateTwoslashOptions(options))

  return createTransformerFactoryAsync(
    defaultTwoslasher,
    rendererRich(options.rendererRich),
  )(options)
}
