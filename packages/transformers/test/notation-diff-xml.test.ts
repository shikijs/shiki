import { codeToHtml } from 'shiki'
import { expect, it } from 'vitest'
import { transformerNotationDiff } from '../src'

it('transformerNotationDiff matches xml comments split by the illegal `--` token', async () => {
  const html = await codeToHtml('<Reference Include="Assembly-CSharp" /> <!-- [!code --] -->', {
    lang: 'xml',
    theme: 'vitesse-light',
    transformers: [
      transformerNotationDiff(),
    ],
  })

  expect(html).toContain('<span class="line diff remove">')
  expect(html).not.toContain('[!code')
  expect(html).not.toContain('&#x3C;!--')
})
