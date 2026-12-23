import type { Root } from 'hast'
import type { ShikiTransformerAsync } from 'shiki'
import fs from 'node:fs/promises'
import { createJavaScriptRegexEngine } from '@shikijs/engine-javascript'
import javascript from '@shikijs/langs/javascript'
import vitesseLight from '@shikijs/themes/vitesse-light'
import rehypeRaw from 'rehype-raw'
import rehypeStringify from 'rehype-stringify'
import remarkParse from 'remark-parse'
import remarkRehype from 'remark-rehype'
import { createHighlighter } from 'shiki'
import { createHighlighterCore } from 'shiki/core'
import { unified } from 'unified'

import { visit } from 'unist-util-visit'
import { expect, it, vi } from 'vitest'
import { transformerMetaHighlight } from '../../transformers/src'
import rehypeShikiFromHighlighter from '../src/core'

it.each([false, true])('run with core: %s', async (core) => {
  using highlighter = core
    ? await createHighlighterCore({
        themes: [vitesseLight],
        langs: [javascript],
        engine: createJavaScriptRegexEngine(),
      })
    : await createHighlighter({
        themes: ['vitesse-light'],
        langs: ['javascript'],
      })

  const file = unified()
    .use(remarkParse)
    .use(remarkRehype)
    .use(rehypeShikiFromHighlighter, highlighter, {
      theme: 'vitesse-light',
      defaultLanguage: 'text',
      transformers: [
        transformerMetaHighlight(),
      ],
    })
    .use(rehypeStringify)
    .processSync(await fs.readFile(new URL('./fixtures/a.md', import.meta.url)))

  await expect(file.toString()).toMatchFileSnapshot('./fixtures/a.core.out.html')
})

it('keeps metadata and code distinct in cache keys', async () => {
  using highlighter = await createHighlighter({
    themes: ['vitesse-light'],
    langs: [],
  })

  const markdown = '```text first:second\nthird\n```\n\n```text first\nsecond:third\n```'
  const render = (cache?: Map<string, Root>) => unified()
    .use(remarkParse)
    .use(remarkRehype)
    .use(rehypeShikiFromHighlighter, highlighter, {
      theme: 'vitesse-light',
      cache,
    })
    .use(rehypeStringify)
    .processSync(markdown)
    .toString()

  const expected = render()
  const cache = new Map<string, Root>()
  expect(render(cache)).toBe(expected)
  expect(cache.size).toBe(2)
  expect(render(cache)).toBe(expected)
  expect(cache.size).toBe(2)
})

it('run with lazy', async () => {
  using highlighter = await createHighlighter({
    themes: [
      'vitesse-light',
    ],
    langs: [],
  })

  const file = await unified()
    .use(remarkParse)
    .use(remarkRehype)
    .use(rehypeShikiFromHighlighter, highlighter, {
      lazy: true,
      theme: 'vitesse-light',
      defaultLanguage: 'text',
      transformers: [
        transformerMetaHighlight(),
      ],
    })
    .use(rehypeStringify)
    .process(await fs.readFile(new URL('./fixtures/a.md', import.meta.url)))

  await expect(file.toString()).toMatchFileSnapshot('./fixtures/a.core.out.html')
})

it('run with rehype-raw', async () => {
  using highlighter = await createHighlighter({
    themes: [
      'vitesse-light',
    ],
    langs: [
      'javascript',
    ],
  })

  const rehypeMetaString = () => (tree: Root) => {
    visit(tree, 'element', (node) => {
      if (node.tagName === 'code' && node.data?.meta) {
        node.properties ??= {}
        node.properties.metastring = node.data.meta
      }
    })
  }

  const file = unified()
    .use(remarkParse)
    .use(remarkRehype)
    .use(rehypeMetaString)
    .use(rehypeRaw)
    .use(rehypeShikiFromHighlighter, highlighter, {
      theme: 'vitesse-light',
      defaultLanguage: 'text',
      transformers: [
        transformerMetaHighlight(),
      ],
    })
    .use(rehypeStringify)
    .processSync(await fs.readFile(new URL('./fixtures/a.md', import.meta.url)))

  await expect(file.toString()).toMatchFileSnapshot('./fixtures/a.core.out.html')
})

it('run with lazy + fallback language', async () => {
  using highlighter = await createHighlighter({
    themes: [
      'vitesse-light',
    ],
    langs: [],
  })

  const file = await unified()
    .use(remarkParse)
    .use(remarkRehype)
    .use(rehypeShikiFromHighlighter, highlighter, {
      lazy: true,
      theme: 'vitesse-light',
      defaultLanguage: 'text',
      fallbackLanguage: 'text',
      langs: [],
    })
    .use(rehypeStringify)
    .process(await fs.readFile(new URL('./fixtures/d.md', import.meta.url)))

  await expect(file.toString()).toMatchFileSnapshot('./fixtures/d.out.html')
})

it('lazy loading error handling with fallbackLanguage', async () => {
  using highlighter = await createHighlighter({
    themes: ['vitesse-light'],
    langs: ['text'],
  })

  // Create a mock highlighter that fails to load a specific language
  const mockHighlighter = {
    ...highlighter,
    loadLanguage: async (...langs: Parameters<typeof highlighter.loadLanguage>) => {
      const lang = langs[0] as string
      if (lang === 'nonexistent-lang') {
        throw new Error(`Language 'nonexistent-lang' not found`)
      }
      return highlighter.loadLanguage(...langs)
    },
  }

  const markdown = '```nonexistent-lang\nconst x = 1\n```'

  const file = await unified()
    .use(remarkParse)
    .use(remarkRehype)
    .use(rehypeShikiFromHighlighter, mockHighlighter, {
      lazy: true,
      theme: 'vitesse-light',
      fallbackLanguage: 'text',
    })
    .use(rehypeStringify)
    .process(markdown)

  // Should use fallback language (text) instead of throwing
  expect(file.toString()).toContain('<pre')
  expect(file.toString()).toContain('<code')
})

it('lazy loading error handling with onError callback', async () => {
  using highlighter = await createHighlighter({
    themes: ['vitesse-light'],
    langs: ['text'],
  })

  const errors: unknown[] = []
  const onError = (error: unknown) => {
    errors.push(error)
  }

  // Create a mock highlighter that fails to load a specific language
  const mockHighlighter = {
    ...highlighter,
    loadLanguage: async (...langs: Parameters<typeof highlighter.loadLanguage>) => {
      const lang = langs[0] as string
      if (lang === 'failing-lang') {
        throw new Error(`Language 'failing-lang' not found`)
      }
      return highlighter.loadLanguage(...langs)
    },
  }

  const markdown = '```failing-lang\nconst x = 1\n```'

  await unified()
    .use(remarkParse)
    .use(remarkRehype)
    .use(rehypeShikiFromHighlighter, mockHighlighter, {
      lazy: true,
      theme: 'vitesse-light',
      onError,
    })
    .use(rehypeStringify)
    .process(markdown)

  // onError should be called
  expect(errors.length).toBeGreaterThan(0)
  expect(errors[0]).toBeInstanceOf(Error)
})

it('onFallback with lazy sync error', async () => {
  using highlighter = await createHighlighter({
    themes: ['vitesse-light'],
    langs: ['text'],
  })

  const mockHighlighter = {
    ...highlighter,
    loadLanguage: (...langs: Parameters<typeof highlighter.loadLanguage>) => {
      const lang = langs[0] as string
      if (lang === 'sync-fail-lang')
        throw new Error(`Language 'sync-fail-lang' not found`)
      return highlighter.loadLanguage(...langs)
    },
  }

  const onFallback = vi.fn()
  const file = await unified()
    .use(remarkParse)
    .use(remarkRehype)
    .use(rehypeShikiFromHighlighter, mockHighlighter, {
      lazy: true,
      theme: 'vitesse-light',
      fallbackLanguage: 'text',
      onFallback,
    })
    .use(rehypeStringify)
    .process('```sync-fail-lang\nconst x = 1\n```')

  expect(onFallback).toHaveBeenCalledWith({
    requestedLanguage: 'sync-fail-lang',
    fallbackLanguage: 'text',
  })
  expect(file.toString()).toContain('<pre')
})

it('onFallback with lazy async error', async () => {
  using highlighter = await createHighlighter({
    themes: ['vitesse-light'],
    langs: ['text'],
  })

  const mockHighlighter = {
    ...highlighter,
    loadLanguage: async (...langs: Parameters<typeof highlighter.loadLanguage>) => {
      const lang = langs[0] as string
      if (lang === 'unknown-lang')
        throw new Error(`Language 'unknown-lang' not found`)
      return highlighter.loadLanguage(...langs)
    },
  }

  const onFallback = vi.fn()
  const file = await unified()
    .use(remarkParse)
    .use(remarkRehype)
    .use(rehypeShikiFromHighlighter, mockHighlighter, {
      lazy: true,
      theme: 'vitesse-light',
      fallbackLanguage: 'text',
      onFallback,
    })
    .use(rehypeStringify)
    .process('```unknown-lang\nconst x = 1\n```')

  expect(onFallback).toHaveBeenCalledWith({
    requestedLanguage: 'unknown-lang',
    fallbackLanguage: 'text',
  })
  expect(file.toString()).toContain('<pre')
})

it('onFallback with non-lazy fallback', async () => {
  using highlighter = await createHighlighter({
    themes: ['vitesse-light'],
    langs: ['javascript'],
  })

  const onFallback = vi.fn()
  const file = await unified()
    .use(remarkParse)
    .use(remarkRehype)
    .use(rehypeShikiFromHighlighter, highlighter, {
      theme: 'vitesse-light',
      fallbackLanguage: 'javascript',
      onFallback,
    })
    .use(rehypeStringify)
    .process('```python\nprint("hello")\n```')

  expect(onFallback).toHaveBeenCalledWith({
    requestedLanguage: 'python',
    fallbackLanguage: 'javascript',
  })
  expect(file.toString()).toContain('<pre')
})

it('lazy loading error handling throws when no fallback or onError', async () => {
  using highlighter = await createHighlighter({
    themes: ['vitesse-light'],
    langs: ['text'],
  })

  // Create a mock highlighter that fails to load a specific language
  const mockHighlighter = {
    ...highlighter,
    loadLanguage: async (...langs: Parameters<typeof highlighter.loadLanguage>) => {
      const lang = langs[0] as string
      if (lang === 'error-lang') {
        throw new Error(`Language 'error-lang' not found`)
      }
      return highlighter.loadLanguage(...langs)
    },
  }

  const markdown = '```error-lang\nconst x = 1\n```'

  await expect(
    unified()
      .use(remarkParse)
      .use(remarkRehype)
      .use(rehypeShikiFromHighlighter, mockHighlighter, {
        lazy: true,
        theme: 'vitesse-light',
      })
      .use(rehypeStringify)
      .process(markdown),
  ).rejects.toThrow()
})

it('unwraps Root nodes from highlighted HAST output (#1033)', async () => {
  using highlighter = await createHighlighter({
    themes: ['vitesse-light'],
    langs: ['javascript'],
  })

  const processor = unified()
    .use(remarkParse)
    .use(remarkRehype)
    .use(rehypeShikiFromHighlighter, highlighter, {
      theme: 'vitesse-light',
      inline: 'tailing-curly-colon',
    })

  const markdown = '```js\nconst a = 1\n```\n\nInline `const b = 2{:js}` code'
  const tree = await processor.run(processor.parse(markdown)) as Root

  const rootNodes: unknown[] = []
  visit(tree, 'root', (node) => {
    rootNodes.push(node)
  })

  expect(rootNodes).toHaveLength(1)
  expect(rootNodes[0]).toBe(tree)
  expect(tree.children[0]).toMatchObject({
    type: 'element',
    tagName: 'pre',
  })
})

it('unwraps Root nodes cleanly with lazy loading and multiple children', async () => {
  using highlighter = await createHighlighter({
    themes: ['vitesse-light'],
    langs: [],
  })

  const processor = unified()
    .use(remarkParse)
    .use(remarkRehype)
    .use(rehypeShikiFromHighlighter, highlighter, {
      lazy: true,
      theme: 'vitesse-light',
      transformers: [
        {
          root(node) {
            node.children.unshift({
              type: 'element',
              tagName: 'div',
              properties: { class: 'wrapper-header' },
              children: [],
            })
          },
        },
      ],
    })

  const markdown = '```js\nconst a = 1\n```\n\n```ts\nconst b: number = 2\n```'
  const tree = await processor.run(processor.parse(markdown)) as Root

  const rootNodes: unknown[] = []
  visit(tree, 'root', (node) => {
    rootNodes.push(node)
  })

  expect(rootNodes).toHaveLength(1)
  const elements = tree.children.filter(c => c.type === 'element')
  expect(elements.map(e => e.tagName)).toEqual(['div', 'pre', 'div', 'pre'])
})

it('preserves processSync() when lazy: false and only sync transformers (including preprocess) are used', async () => {
  using highlighter = await createHighlighter({
    themes: ['vitesse-light'],
    langs: ['javascript'],
  })

  const file = unified()
    .use(remarkParse)
    .use(remarkRehype)
    .use(rehypeShikiFromHighlighter, highlighter, {
      theme: 'vitesse-light',
      transformers: [
        {
          name: 'sync-preprocess',
          preprocess(code) {
            return code.replace('oldVal', 'newVal')
          },
        },
      ],
    })
    .use(rehypeStringify)
    .processSync('```js\nconst oldVal = 1\n```')

  expect(file.toString()).toContain('newVal')
  expect(file.toString()).not.toContain('oldVal')
})

it('supports ShikiTransformerAsync with lazy: false and lazy: true', async () => {
  using highlighter = await createHighlighter({
    themes: ['vitesse-light'],
    langs: ['javascript'],
  })

  const asyncTransformer: ShikiTransformerAsync = {
    name: 'rehype-async',
    async preprocess(code) {
      await new Promise(resolve => setTimeout(resolve, 5))
      return code.replace('BEFORE', 'AFTER')
    },
  }

  const nonLazyFile = await unified()
    .use(remarkParse)
    .use(remarkRehype)
    .use(rehypeShikiFromHighlighter, highlighter, {
      theme: 'vitesse-light',
      transformers: [asyncTransformer],
    })
    .use(rehypeStringify)
    .process('```js\nconst BEFORE = 1\n```')

  expect(nonLazyFile.toString()).toContain('AFTER')
  expect(nonLazyFile.toString()).not.toContain('BEFORE')

  const lazyFile = await unified()
    .use(remarkParse)
    .use(remarkRehype)
    .use(rehypeShikiFromHighlighter, highlighter, {
      lazy: true,
      theme: 'vitesse-light',
      transformers: [asyncTransformer],
    })
    .use(rehypeStringify)
    .process('```ts\nconst BEFORE: number = 1\n```')

  expect(lazyFile.toString()).toContain('AFTER')
  expect(lazyFile.toString()).not.toContain('BEFORE')
})

it('does not let fallbackLanguage swallow transformer errors (lazy: true and lazy: false)', async () => {
  using highlighter = await createHighlighter({
    themes: ['vitesse-light'],
    langs: ['javascript', 'text'],
  })

  const onFallback = vi.fn()
  const failingTransformer: ShikiTransformerAsync = {
    name: 'failing-async',
    async preprocess() {
      throw new Error('Transformer boom')
    },
  }

  await expect(
    unified()
      .use(remarkParse)
      .use(remarkRehype)
      .use(rehypeShikiFromHighlighter, highlighter, {
        lazy: true,
        theme: 'vitesse-light',
        fallbackLanguage: 'text',
        onFallback,
        transformers: [failingTransformer],
      })
      .use(rehypeStringify)
      .process('```ts\nconst a = 1\n```'),
  ).rejects.toThrow('Transformer boom')

  expect(onFallback).not.toHaveBeenCalled()

  // Also verify with sync transformer throwing when lazy: true
  const failingSyncTransformer = {
    name: 'failing-sync',
    preprocess() {
      throw new Error('Sync transformer boom')
    },
  }

  await expect(
    unified()
      .use(remarkParse)
      .use(remarkRehype)
      .use(rehypeShikiFromHighlighter, highlighter, {
        lazy: true,
        theme: 'vitesse-light',
        fallbackLanguage: 'text',
        onFallback,
        transformers: [failingSyncTransformer],
      })
      .use(rehypeStringify)
      .process('```python\nx = 1\n```'),
  ).rejects.toThrow('Sync transformer boom')

  expect(onFallback).not.toHaveBeenCalled()

  // And with lazy: false
  await expect(
    unified()
      .use(remarkParse)
      .use(remarkRehype)
      .use(rehypeShikiFromHighlighter, highlighter, {
        lazy: false,
        theme: 'vitesse-light',
        fallbackLanguage: 'text',
        onFallback,
        transformers: [failingTransformer],
      })
      .use(rehypeStringify)
      .process('```js\nconst a = 1\n```'),
  ).rejects.toThrow('Transformer boom')

  expect(onFallback).not.toHaveBeenCalled()
})
