import type { TwoslashAsyncInstance, TwoslashReturn } from 'twoslash'
import type { TwoslashTypesCache } from '../src'
import { codeToHast, codeToHtml, createHighlighter } from 'shiki'
import { createTwoslasherAsync } from 'twoslash'
import { describe, expect, it, vi } from 'vitest'
import {
  createTransformerFactoryAsync,
  rendererRich,
  ShikiTwoslashError,
  transformerTwoslash,
  transformerTwoslashAsync,
} from '../src'

function createMockTwoslashAsyncInstance(options?: {
  delayMs?: number
  onCall?: (code: string, lang?: string) => void
}) {
  const close = vi.fn(async () => {
    if (options?.delayMs)
      await new Promise(resolve => setTimeout(resolve, options.delayMs))
  })

  const run = vi.fn(async (code: string, lang?: string): Promise<TwoslashReturn> => {
    options?.onCall?.(code, lang)
    if (options?.delayMs)
      await new Promise(resolve => setTimeout(resolve, options.delayMs))

    const cleanCode = code.replace('// @mock-ts7\n', '')
    return {
      code: cleanCode,
      nodes: [
        {
          type: 'hover',
          start: 6,
          length: 1,
          line: 0,
          character: 6,
          target: 'x',
          text: 'const x: 42',
        },
      ],
      meta: {
        extension: lang || 'ts',
        removals: [],
        compilerOptions: {},
        handbookOptions: {} as any,
        flagNotations: [],
        virtualFiles: [],
        positionQueries: [],
        positionCompletions: [],
        positionHighlights: [],
      },
      hovers: [],
      queries: [],
      completions: [],
      errors: [],
      highlights: [],
      tags: [],
    }
  })

  const instance = Object.assign(run, { close }) as TwoslashAsyncInstance & {
    mock: typeof run.mock
    close: typeof close
  }

  return { instance, run, close }
}

describe('transformerTwoslashAsync', () => {
  it('matches sync transformerTwoslash output on installed TypeScript', async () => {
    const sample = `
const a = 1
//    ^?
`.trim()

    using highlighter = await createHighlighter({
      themes: ['vitesse-dark'],
      langs: ['ts'],
    })

    const syncHtml = highlighter.codeToHtml(sample, {
      lang: 'ts',
      theme: 'vitesse-dark',
      transformers: [
        transformerTwoslash({ cache: false }),
      ],
    })

    await using asyncTransformer = transformerTwoslashAsync({ cache: false })

    const asyncHtml = await highlighter.codeToHtmlAsync(sample, {
      lang: 'ts',
      theme: 'vitesse-dark',
      transformers: [asyncTransformer],
    })

    expect(asyncHtml).toBe(syncHtml)

    const shorthandHtml = await codeToHtml(sample, {
      lang: 'ts',
      theme: 'vitesse-dark',
      transformers: [asyncTransformer],
    })

    expect(shorthandHtml).toBe(syncHtml)
  })

  it('works with real createTwoslasherAsync via createTransformerFactoryAsync', async () => {
    const twoslasher = createTwoslasherAsync({ cache: false })
    await using transformer = createTransformerFactoryAsync(twoslasher, rendererRich())()

    const html = await codeToHtml('const value = "hello"\n//    ^?', {
      lang: 'ts',
      theme: 'vitesse-dark',
      transformers: [transformer],
    })

    expect(html).toContain('twoslash-popup-code')
    expect(html.replace(/<[^>]+>/g, '')).toContain('const value: "hello"')
  })

  it('supports mock TS 7 TwoslashAsyncInstance with async execution, close(), and [Symbol.asyncDispose]', async () => {
    const { instance, run, close } = createMockTwoslashAsyncInstance({ delayMs: 5 })

    const factory = createTransformerFactoryAsync(instance, rendererRich())
    const transformer = factory()

    const html = await codeToHtml('// @mock-ts7\nconst x = 42', {
      lang: 'ts',
      theme: 'vitesse-dark',
      transformers: [transformer],
    })

    expect(run).toHaveBeenCalledTimes(1)
    expect(html).toContain('twoslash-popup-code')
    expect(html.replace(/<[^>]+>/g, '')).toContain('const x: 42')
    expect(html).not.toContain('@mock-ts7')
    expect(close).not.toHaveBeenCalled()

    // close() is idempotent
    await transformer.close()
    await transformer.close()
    expect(close).toHaveBeenCalledTimes(1)

    // [Symbol.asyncDispose] calls close()
    const disposed = createMockTwoslashAsyncInstance({ delayMs: 5 })
    {
      await using t = createTransformerFactoryAsync(disposed.instance, rendererRich())()
      const hast = await codeToHast('// @mock-ts7\nconst x = 42', {
        lang: 'ts',
        theme: 'vitesse-dark',
        transformers: [t],
      })
      expect(hast.children.length).toBeGreaterThan(0)
      expect(disposed.close).not.toHaveBeenCalled()
    }
    expect(disposed.close).toHaveBeenCalledTimes(1)
  })

  it('does not close caller-provided options.twoslasher (caller retains ownership)', async () => {
    const callerOwned = createMockTwoslashAsyncInstance({ delayMs: 5 })

    {
      await using transformer = transformerTwoslashAsync({
        twoslasher: callerOwned.instance,
      })

      const html = await codeToHtml('// @mock-ts7\nconst x = 42', {
        lang: 'ts',
        theme: 'vitesse-dark',
        transformers: [transformer],
      })
      expect(html.replace(/<[^>]+>/g, '')).toContain('const x: 42')
      await transformer.close()
    }

    expect(callerOwned.run).toHaveBeenCalledTimes(1)
    expect(callerOwned.close).not.toHaveBeenCalled()

    // Same ownership semantics for createTransformerFactoryAsync when options.twoslasher overrides defaultTwoslasher
    const defaultMock = createMockTwoslashAsyncInstance()
    const overrideMock = createMockTwoslashAsyncInstance()
    const transformer = createTransformerFactoryAsync(defaultMock.instance, rendererRich())({
      twoslasher: overrideMock.instance,
    })
    await codeToHtml('// @mock-ts7\nconst x = 42', {
      lang: 'ts',
      theme: 'vitesse-dark',
      transformers: [transformer],
    })
    await transformer.close()
    expect(overrideMock.run).toHaveBeenCalledTimes(1)
    expect(overrideMock.close).not.toHaveBeenCalled()
    expect(defaultMock.run).not.toHaveBeenCalled()
    expect(defaultMock.close).not.toHaveBeenCalled()
  })

  it('supports TwoslashTypesCache with async twoslasher', async () => {
    const { instance, run } = createMockTwoslashAsyncInstance({ delayMs: 5 })
    const store = new Map<string, any>()
    const init = vi.fn()
    const typesCache: TwoslashTypesCache = {
      init,
      read(code) {
        return store.get(code) ?? null
      },
      write(code, data) {
        store.set(code, data)
      },
    }

    await using transformer = createTransformerFactoryAsync(instance, rendererRich())({
      typesCache,
    })

    expect(init).toHaveBeenCalledTimes(1)

    const html1 = await codeToHtml('// @mock-ts7\nconst x = 42', {
      lang: 'ts',
      theme: 'vitesse-dark',
      transformers: [transformer],
    })
    const html2 = await codeToHtml('// @mock-ts7\nconst x = 42', {
      lang: 'ts',
      theme: 'vitesse-dark',
      transformers: [transformer],
    })

    expect(run).toHaveBeenCalledTimes(1)
    expect(html2).toBe(html1)
  })

  it('guides users to transformerTwoslashAsync when sync transformerTwoslash encounters TS 7', () => {
    const fakeTs7 = { versionMajorMinor: '7.0' } as any

    expect(() => transformerTwoslash({ tsModule: fakeTs7 })).toThrow(ShikiTwoslashError)
    expect(() => transformerTwoslash({ tsModule: fakeTs7 })).toThrow(/transformerTwoslashAsync/)
  })

  it('rejects transformerTwoslashAsync on sync highlighter methods at compile time', async () => {
    using highlighter = await createHighlighter({
      themes: ['vitesse-dark'],
      langs: ['ts'],
    })

    await using asyncTransformer = transformerTwoslashAsync({ cache: false })

    if (false as boolean) {
      highlighter.codeToHtml('const a = 1', {
        lang: 'ts',
        theme: 'vitesse-dark',
        // @ts-expect-error transformerTwoslashAsync must be rejected by sync highlighter.codeToHtml
        transformers: [asyncTransformer],
      })

      highlighter.codeToHast('const a = 1', {
        lang: 'ts',
        theme: 'vitesse-dark',
        // @ts-expect-error transformerTwoslashAsync must be rejected by sync highlighter.codeToHast
        transformers: [asyncTransformer],
      })
    }
  })
})
