import type { ShikiTransformer } from 'shiki'
import { codeToHtml } from 'shiki'
import { describe, expect, it } from 'vitest'
import {
  transformerNotationDiff,
  transformerNotationErrorLevel,
  transformerNotationFocus,
  transformerNotationHighlight,
  transformerNotationWordHighlight,
  transformerRenderIndentGuides,
} from '../src'

// The blank line gets an indent guide without any text in it
function getCode(notation: string) {
  return `if (a) {\n  foo()\n\n  bar() // [!code ${notation}]\n}`
}

async function render(code: string, transformer: ShikiTransformer) {
  return await codeToHtml(code, {
    lang: 'js',
    theme: 'nord',
    transformers: [
      transformerRenderIndentGuides(),
      transformer,
    ],
  })
}

describe('notations after indent guides on a blank line', () => {
  it.each([
    ['++', 'line diff add', transformerNotationDiff],
    ['focus', 'line focused', transformerNotationFocus],
    ['highlight', 'line highlighted', transformerNotationHighlight],
    ['error', 'line highlighted error', transformerNotationErrorLevel],
  ])('[!code %s]', async (notation, className, transformer) => {
    for (const matchAlgorithm of ['v1', 'v3'] as const) {
      const html = await render(getCode(notation), transformer({ matchAlgorithm }))
      expect(html).toContain(`<span class="${className}">`)
      expect(html.replace(/<[^>]+>/g, '')).toBe('if (a) {\n  foo()\n\n  bar() \n}')
    }
  })

  it('[!code word:xxx]', async () => {
    const html = await render(
      '// [!code word:foo]\nif (a) {\n  foo()\n\n  foo()\n}',
      transformerNotationWordHighlight(),
    )
    expect(html.match(/<span[^>]*highlighted-word[^>]*>foo<\/span>/g)).toHaveLength(2)
  })
})
