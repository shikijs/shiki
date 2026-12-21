import { codeToHtml } from 'shiki'
import { expect, it } from 'vitest'
import { parseMetaHighlightString, transformerMetaHighlight } from '../src/transformers/meta-highlight'

it('parseHighlightLines', () => {
  expect(parseMetaHighlightString('')).toBe(null)
  expect(parseMetaHighlightString('{1}')).toEqual([1])
  expect(parseMetaHighlightString('{1,2}')).toEqual([1, 2])
  expect(parseMetaHighlightString('{1,2-4,5}')).toEqual([1, 2, 3, 4, 5])
  expect(parseMetaHighlightString('{1-1}')).toEqual([1])
  expect(parseMetaHighlightString('title="foo.ts" {1,3-4}')).toEqual([1, 3, 4])
  expect(parseMetaHighlightString('add={1,3}')).toBe(null)
  expect(parseMetaHighlightString('add={1,3} {2,4}')).toEqual([2, 4])
  expect(parseMetaHighlightString('{1,3} remove={2}')).toEqual([1, 3])
})

it('preserves default <pre> class and supports opt-in classActivePre/classActiveCode', async () => {
  const code = 'const a = 1\nconst b = 2'

  const defaultHtml = await codeToHtml(code, {
    lang: 'js',
    theme: 'github-dark',
    meta: { __raw: '{1}' },
    transformers: [
      transformerMetaHighlight(),
    ],
  })
  expect(defaultHtml).not.toContain('has-highlighted')
  expect(defaultHtml).toContain('<span class="line highlighted">')

  const optInHtml = await codeToHtml(code, {
    lang: 'js',
    theme: 'github-dark',
    meta: { __raw: '{1}' },
    transformers: [
      transformerMetaHighlight({
        classActivePre: 'has-highlighted',
        classActiveCode: 'has-highlighted-code',
      }),
    ],
  })
  expect(optInHtml).toContain('has-highlighted"')
  expect(optInHtml).toContain('<code class="has-highlighted-code">')
})
