import { codeToHtml } from 'shiki'
import { describe, expect, it } from 'vitest'
import { transformerNotationHighlight } from '../src'

function render(code: string, matchAlgorithm?: 'v1' | 'v3', theme = 'github-dark'): Promise<string> {
  return codeToHtml(code, {
    lang: 'tsx',
    theme,
    transformers: [
      transformerNotationHighlight({ matchAlgorithm }),
    ],
  })
}

function getLines(html: string): string[] {
  return [
    ...html.matchAll(/<span class="line([^"]*)">(.*)/g),
  ]
    .map(([, cls, rest]) => `${cls.trim()}|${rest.replace(/<[^>]+>/g, '').replace(/&#x3C;/g, '<')}`)
}

describe('jsx comment notations', () => {
  const sameLine = `<div>\n  <div /> {/* [!code highlight] */}\n</div>`

  for (const algorithm of [undefined, 'v1', 'v3'] as const) {
    it(`removes the braces of a same-line comment (${algorithm ?? 'default'})`, async () => {
      expect(getLines(await render(sameLine, algorithm))).toEqual([
        '|<div>',
        'highlighted|  <div />',
        '|</div>',
      ])
    })
  }

  it('removes a brace that has a token of its own', async () => {
    // one-dark-pro colors the brace apart from the tag, so `{` is its own token
    const html = await render(sameLine, undefined, 'one-dark-pro')
    expect(getLines(html)).toEqual([
      '|<div>',
      'highlighted|  <div /> ',
      '|</div>',
    ])
    expect(html).not.toMatch(/<span[^>]*><\/span>/)
  })

  it('highlights the next line from an own-line comment (v3)', async () => {
    const code = `<div>\n  {/* [!code highlight] */}\n  <div />\n</div>`
    expect(getLines(await render(code, 'v3'))).toEqual([
      '|<div>',
      'highlighted|  <div />',
      '|</div>',
    ])
  })

  it('keeps the braces of a block that is not a JSX container', async () => {
    const code = `function f() {/* [!code highlight] */}`
    expect(getLines(await render(code))).toEqual([
      'highlighted|function f() {}',
    ])
  })
})
