import { createHighlighterCore } from '@shikijs/core'
import { expect, it } from 'vitest'
import { createJavaScriptRegexEngine } from '../src/engine-compile'
import { createJavaScriptRawEngine } from '../src/engine-raw'

const isNode20andUp = process.version.replace(/^v/, '').split('.').map(Number)[0] >= 20

// Only run this test on Node.js 20+
it.runIf(isNode20andUp)('work with precompile grammar', async () => {
  const shiki = await createHighlighterCore({
    themes: [
      import('@shikijs/themes/vitesse-light'),
    ],
    langs: [
      import('@shikijs/langs-precompiled/js'),
    ],
    engine: createJavaScriptRawEngine(),
  })

  expect(
    shiki.codeToHtml('console.log', { lang: 'js', theme: 'vitesse-light' }),
  )
    .toMatchInlineSnapshot(`"<pre class="shiki vitesse-light" style="background-color:#ffffff;color:#393a34" tabindex="0"><code><span class="line"><span style="color:#B07D48">console</span><span style="color:#999999">.</span><span style="color:#B07D48">log</span></span></code></pre>"`)
})

// https://github.com/shikijs/shiki/issues/918
it.runIf(isNode20andUp)('partially precompiled grammars with end/while backreferences match JS engine', async () => {
  const cases = [
    {
      name: 'python',
      precompiled: () => import('@shikijs/langs-precompiled/python'),
      original: () => import('@shikijs/langs/python'),
      code: '"""test"""\nx = 1\nf"""hello"""\n',
    },
    {
      name: 'html',
      precompiled: () => import('@shikijs/langs-precompiled/html'),
      original: () => import('@shikijs/langs/html'),
      code: '<math>content</math>\n<div class="foo">bar</div>\n<svg><circle cx="1" /></svg>\n',
    },
    {
      name: 'perl',
      precompiled: () => import('@shikijs/langs-precompiled/perl'),
      original: () => import('@shikijs/langs/perl'),
      code: 'q(single quoted)\nqq{double quoted}\nqw(word list)\nm/match/;\n',
    },
    {
      name: 'yaml',
      precompiled: () => import('@shikijs/langs-precompiled/yaml'),
      original: () => import('@shikijs/langs/yaml'),
      code: 'key: value\nblock: |\n  literal\n  block\nfolded: >\n  folded\n  block\n',
    },
  ]

  const theme = await import('@shikijs/themes/vitesse-light')

  for (const c of cases) {
    using precompiled = await createHighlighterCore({
      themes: [theme],
      langs: [
        c.precompiled(),
      ],
      engine: createJavaScriptRegexEngine(),
    })
    using original = await createHighlighterCore({
      themes: [theme],
      langs: [
        c.original(),
      ],
      engine: createJavaScriptRegexEngine(),
    })

    expect(
      precompiled.codeToHtml(c.code, { lang: c.name, theme: 'vitesse-light' }),
      c.name,
    ).toBe(
      original.codeToHtml(c.code, { lang: c.name, theme: 'vitesse-light' }),
    )
  }
})

it.runIf(isNode20andUp)('raw engine throws clear error on uncompiled backreference pattern', async () => {
  using shiki = await createHighlighterCore({
    themes: [import('@shikijs/themes/vitesse-light')],
    langs: [import('@shikijs/langs-precompiled/python')],
    engine: createJavaScriptRawEngine(),
  })

  expect(() =>
    shiki.codeToHtml('"""test"""', { lang: 'python', theme: 'vitesse-light' }),
  ).toThrow(/createJavaScriptRegexEngine/)
})
