import type { ShikiTransformer, ShikiTransformerAsync } from '@shikijs/types'
import { createJavaScriptRegexEngine } from '@shikijs/engine-javascript'
import { describe, expect, expectTypeOf, it } from 'vitest'
import { codeToHast, codeToHastAsync, codeToHtml, codeToHtmlAsync, createHighlighterCore, hastToHtml } from '../src'

async function createTestHighlighter() {
  return createHighlighterCore({
    themes: [
      import('@shikijs/themes/vitesse-light'),
    ],
    langs: [
      import('@shikijs/langs/javascript'),
      import('@shikijs/langs/typescript'),
    ],
    engine: createJavaScriptRegexEngine(),
  })
}

describe('async transformers', () => {
  it('codeToHastAsync sequentially awaits preprocess hooks in enforcement order', async () => {
    using shiki = await createTestHighlighter()
    const order: string[] = []

    const preTransformer: ShikiTransformerAsync = {
      name: 'pre-async',
      enforce: 'pre',
      async preprocess(code) {
        await new Promise(resolve => setTimeout(resolve, 15))
        order.push('pre')
        return `${code} /* pre */`
      },
    }

    const normalTransformer: ShikiTransformerAsync = {
      name: 'normal-async',
      async preprocess(code) {
        await new Promise(resolve => setTimeout(resolve, 5))
        order.push('normal')
        ;(this.meta as Record<string, unknown>).tag = 'from-preprocess'
        return `${code} /* normal */`
      },
      pre(node) {
        node.properties['data-tag'] = String((this.meta as Record<string, unknown>).tag)
      },
    }

    const postTransformer: ShikiTransformerAsync = {
      name: 'post-async',
      enforce: 'post',
      async preprocess() {
        order.push('post')
        // returning void preserves previous input
      },
    }

    const hast = await shiki.codeToHastAsync('const a = 1', {
      lang: 'js',
      theme: 'vitesse-light',
      // Declared out of enforcement order on purpose
      transformers: [postTransformer, normalTransformer, preTransformer],
    })

    expect(order).toEqual(['pre', 'normal', 'post'])
    const html = hastToHtml(hast)
    expect(html).toContain('data-tag="from-preprocess"')
    expect(html).toContain('/* pre */')
    expect(html).toContain('/* normal */')
    expect(html.indexOf('/* pre */')).toBeLessThan(html.indexOf('/* normal */'))
  })

  it('codeToHtmlAsync runs async preprocess and chained async postprocess hooks', async () => {
    using shiki = await createTestHighlighter()
    const events: string[] = []

    const first: ShikiTransformerAsync = {
      name: 'first',
      async preprocess(code) {
        await Promise.resolve()
        events.push('preprocess:1')
        return code.replace('foo', 'bar')
      },
      async postprocess(html) {
        await new Promise(resolve => setTimeout(resolve, 10))
        events.push('postprocess:1')
        return `<div class="wrap-1">${html}</div>`
      },
    }

    const second: ShikiTransformerAsync = {
      name: 'second',
      async postprocess(html) {
        await Promise.resolve()
        events.push('postprocess:2')
        return `<section class="wrap-2">${html}</section>`
      },
    }

    const noop: ShikiTransformerAsync = {
      name: 'noop',
      async postprocess() {
        events.push('postprocess:noop')
      },
    }

    const syncTransformer: ShikiTransformer = {
      name: 'sync',
      pre(node) {
        this.addClassToHast(node, 'sync-class')
      },
    }

    const html = await shiki.codeToHtmlAsync('const foo = 1', {
      lang: 'js',
      theme: 'vitesse-light',
      transformers: [first, syncTransformer, second, noop],
    })

    expect(events).toEqual([
      'preprocess:1',
      'postprocess:1',
      'postprocess:2',
      'postprocess:noop',
    ])
    expect(html).toMatch(/^<section class="wrap-2"><div class="wrap-1"><pre class="shiki vitesse-light sync-class"/)
    expect(html).toContain('bar')
    expect(html).not.toContain('foo')
    expect(html.endsWith('</div></section>')).toBe(true)
  })

  it('codeToHtmlAsync matches sync codeToHtml when no transformers are passed', async () => {
    using shiki = await createTestHighlighter()

    const syncHtml = shiki.codeToHtml('const x = 42', { lang: 'js', theme: 'vitesse-light' })
    const asyncHtml = await shiki.codeToHtmlAsync('const x = 42', { lang: 'js', theme: 'vitesse-light' })

    expect(asyncHtml).toBe(syncHtml)
  })

  it('low-level codeToHastAsync and codeToHtmlAsync work directly with primitive', async () => {
    using shiki = await createTestHighlighter()
    const asyncTransformer: ShikiTransformerAsync = {
      async preprocess(code) {
        return code.replace('1', '2')
      },
      async postprocess(html) {
        return `${html}<!--done-->`
      },
    }

    const hast = await codeToHastAsync(shiki, 'const a = 1', {
      lang: 'js',
      theme: 'vitesse-light',
      transformers: [asyncTransformer],
    })
    expect(hastToHtml(hast)).toContain('2')

    const html = await codeToHtmlAsync(shiki, 'const a = 1', {
      lang: 'js',
      theme: 'vitesse-light',
      transformers: [asyncTransformer],
    })
    expect(html).toContain('2')
    expect(html.endsWith('<!--done-->')).toBe(true)
  })

  it('throws a clear ShikiError if async hooks are passed to sync APIs at runtime', async () => {
    using shiki = await createTestHighlighter()

    const asyncPre = {
      async preprocess(code: string) {
        return code
      },
    } as unknown as ShikiTransformer

    const asyncPost = {
      async postprocess(html: string) {
        return html
      },
    } as unknown as ShikiTransformer

    expect(() => shiki.codeToHast('const a = 1', {
      lang: 'js',
      theme: 'vitesse-light',
      transformers: [asyncPre],
    })).toThrow(/codeToHastAsync/)

    expect(() => shiki.codeToHtml('const a = 1', {
      lang: 'js',
      theme: 'vitesse-light',
      transformers: [asyncPost],
    })).toThrow(/codeToHtmlAsync/)
  })

  it('enforces compile-time type safety between sync and async APIs', async () => {
    using shiki = await createTestHighlighter()

    const asyncTransformer: ShikiTransformerAsync = {
      async preprocess(code) {
        return code
      },
      async postprocess(html) {
        return html
      },
    }

    expectTypeOf(shiki.codeToHtml).returns.toEqualTypeOf<string>()
    expectTypeOf(shiki.codeToHtmlAsync).returns.toEqualTypeOf<Promise<string>>()
    expectTypeOf(shiki.codeToHastAsync).returns.toMatchTypeOf<Promise<unknown>>()

    // Compile-time assertions (never executed at runtime)
    if (false as boolean) {
      shiki.codeToHtml('const a = 1', {
        lang: 'js',
        theme: 'vitesse-light',
        // @ts-expect-error ShikiTransformerAsync must be rejected by sync highlighter.codeToHtml
        transformers: [asyncTransformer],
      })

      shiki.codeToHast('const a = 1', {
        lang: 'js',
        theme: 'vitesse-light',
        // @ts-expect-error ShikiTransformerAsync must be rejected by sync highlighter.codeToHast
        transformers: [asyncTransformer],
      })

      codeToHtml(shiki, 'const a = 1', {
        lang: 'js',
        theme: 'vitesse-light',
        // @ts-expect-error ShikiTransformerAsync must be rejected by low-level sync codeToHtml
        transformers: [asyncTransformer],
      })

      codeToHast(shiki, 'const a = 1', {
        lang: 'js',
        theme: 'vitesse-light',
        // @ts-expect-error ShikiTransformerAsync must be rejected by low-level sync codeToHast
        transformers: [asyncTransformer],
      })

      const invalidAsyncHooks: ShikiTransformerAsync = {
        // @ts-expect-error tokens hook must remain strictly synchronous
        async tokens(tokens) {
          return tokens
        },
        // @ts-expect-error root hook must remain strictly synchronous
        async root(hast) {
          return hast
        },
        // @ts-expect-error pre hook must remain strictly synchronous
        async pre(hast) {
          return hast
        },
        // @ts-expect-error code hook must remain strictly synchronous
        async code(hast) {
          return hast
        },
        // @ts-expect-error line hook must remain strictly synchronous
        async line(hast) {
          return hast
        },
        // @ts-expect-error span hook must remain strictly synchronous
        async span(hast) {
          return hast
        },
      }
      void invalidAsyncHooks
    }
  })
})
