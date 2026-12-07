import { createBundledHighlighter, createHighlighterCore, createSingletonShorthands, guessEmbeddedLanguages } from '@shikijs/core'
import { createOnigurumaEngine } from '@shikijs/engine-oniguruma'
import { expect, it } from 'vitest'

const markdownWithEmbedded = `
# Markdown with embedded languages

\`\`\`javascript
console.log("hello")
\`\`\`

\`\`\`python
print("hello")
\`\`\`

\`\`\`html
<div class="foo">bar</div>
\`\`\`
`

it('fine-grained bundle - manually load embedded languages', async () => {
  using highlighter = await createHighlighterCore({
    themes: [
      import('@shikijs/themes/nord'),
    ],
    langs: [
      import('@shikijs/langs/markdown'),
      import('@shikijs/langs/javascript'),
      import('@shikijs/langs/python'),
      import('@shikijs/langs/html'),
    ],
    engine: createOnigurumaEngine(import('shiki/wasm')),
  })

  const html = highlighter.codeToHtml(markdownWithEmbedded, {
    lang: 'markdown',
    theme: 'nord',
  })

  expect(html).toContain('console')
  expect(html).toContain('print')
  expect(html).toContain('div')
  expect(html).toMatch(/style="[^"]*color:[^"]*"/)
})

it('fine-grained bundle - dynamically load embedded languages', async () => {
  using highlighter = await createHighlighterCore({
    themes: [
      import('@shikijs/themes/nord'),
    ],
    langs: [
      import('@shikijs/langs/markdown'),
    ],
    engine: createOnigurumaEngine(import('shiki/wasm')),
  })

  expect(highlighter.getLoadedLanguages()).toEqual(['markdown', 'md'])

  const langLoaders: Record<string, () => Promise<any>> = {
    javascript: () => import('@shikijs/langs/javascript'),
    python: () => import('@shikijs/langs/python'),
    html: () => import('@shikijs/langs/html'),
  }

  const embeddedLangs = guessEmbeddedLanguages(markdownWithEmbedded, 'markdown')
  expect(embeddedLangs).toEqual(expect.arrayContaining(['javascript', 'python', 'html']))

  await Promise.all(
    embeddedLangs
      .map(lang => langLoaders[lang])
      .filter(Boolean)
      .map(loader => highlighter.loadLanguage(loader())),
  )

  expect(highlighter.getLoadedLanguages()).toEqual(expect.arrayContaining(['javascript', 'python', 'html']))

  const html = highlighter.codeToHtml(markdownWithEmbedded, {
    lang: 'markdown',
    theme: 'nord',
  })

  expect(html).toMatch(/style="[^"]*color:[^"]*"/)
})

it('fine-grained bundle - custom shorthands with auto-loading', async () => {
  const createHighlighter = createBundledHighlighter({
    langs: {
      javascript: () => import('@shikijs/langs/javascript'),
      python: () => import('@shikijs/langs/python'),
      html: () => import('@shikijs/langs/html'),
      markdown: () => import('@shikijs/langs/markdown'),
    },
    themes: {
      nord: () => import('@shikijs/themes/nord'),
    },
    engine: () => createOnigurumaEngine(import('shiki/wasm')),
  })

  const { codeToHtml, getSingletonHighlighter } = createSingletonShorthands(
    createHighlighter,
    { guessEmbeddedLanguages },
  )

  using singleton = await getSingletonHighlighter()
  expect(singleton.getLoadedLanguages()).toEqual([])

  const html = await codeToHtml(markdownWithEmbedded, {
    lang: 'markdown',
    theme: 'nord',
  })

  expect(singleton.getLoadedLanguages()).toEqual(expect.arrayContaining([
    'markdown',
    'javascript',
    'python',
    'html',
  ]))
  expect(html).toMatch(/style="[^"]*color:[^"]*"/)
})
