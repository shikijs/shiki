import { codeToHtml } from 'shiki'
import { expect, it } from 'vitest'
import { transformerRenderIndentGuides, transformerRenderWhitespace } from '../src'

it('preserves empty indent guides while marking whitespace on adjacent lines', async () => {
  const code = '  a\n\n  b'
  const options = { lang: 'js', theme: 'nord' }
  const guides = transformerRenderIndentGuides()
  const guidesOnly = await codeToHtml(code, {
    ...options,
    transformers: [guides],
  })
  const blankLine = guidesOnly.split('\n')[1]
  expect(blankLine).toContain('--indent-offset: 0ch;')

  const html = await codeToHtml(code, {
    ...options,
    transformers: [
      guides,
      transformerRenderWhitespace(),
    ],
  })
  const [firstLine, middleLine, lastLine] = html.split('\n')
  const markedIndent = '<span class="indent space"> </span>'.repeat(2)
  expect(firstLine).toContain(markedIndent)
  expect(middleLine).toBe(blankLine)
  expect(lastLine).toContain(markedIndent)
  expect(html.replace(/<[^>]+>/g, '')).toBe(code)
})
