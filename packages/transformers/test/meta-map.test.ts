import { codeToHtml } from 'shiki'
import { describe, expect, it } from 'vitest'
import {
  transformerMetaDiff,
  transformerMetaErrorLevel,
  transformerMetaFocus,
  transformerMetaHighlight,
  transformerMetaMap,
} from '../src'

function extractLineClasses(html: string): string[] {
  return [
    ...html.matchAll(/<span class="(line[^"]*)">/g),
  ].map(m => m[1])
}

const sampleCode = [
  'const a = 1',
  'const b = 2',
  'const c = 3',
  'const d = 4',
  'const e = 5',
].join('\n')

describe('transformerMetaMap', () => {
  it('applies custom classMap with string and array values', async () => {
    const html = await codeToHtml(sampleCode, {
      lang: 'ts',
      theme: 'github-dark',
      meta: { __raw: 'note={1,3-4} mark={2,5}' },
      transformers: [
        transformerMetaMap({
          classMap: {
            note: 'highlighted note',
            mark: ['custom', 'marked'],
          },
          classActivePre: 'has-annotations',
          classActiveCode: 'has-annotations-code',
        }),
      ],
    })

    expect(extractLineClasses(html)).toEqual([
      'line highlighted note',
      'line custom marked',
      'line highlighted note',
      'line highlighted note',
      'line custom marked',
    ])
    expect(html).toContain('class="shiki github-dark has-annotations"')
    expect(html).toContain('<code class="has-annotations-code">')
  })

  it('handles repeated keys and respects word/whitespace boundaries', async () => {
    const html = await codeToHtml(sampleCode, {
      lang: 'ts',
      theme: 'github-dark',
      meta: { __raw: 'myadd={1} foo-add={2} add={3} add={5}' },
      transformers: [
        transformerMetaMap({
          classMap: { add: 'diff add' },
          classActivePre: 'has-diff',
        }),
      ],
    })

    expect(extractLineClasses(html)).toEqual([
      'line',
      'line',
      'line diff add',
      'line',
      'line diff add',
    ])
    expect(html).toContain('has-diff')
  })

  it('escapes regex special characters and handles overlapping key prefixes', async () => {
    const html = await codeToHtml(sampleCode, {
      lang: 'ts',
      theme: 'github-dark',
      meta: { __raw: '++={1} foo.bar={2} ab={3} a={4}' },
      transformers: [
        transformerMetaMap({
          classMap: {
            '++': 'plus',
            'foo.bar': 'dotted',
            'a': 'short',
            'ab': 'long',
          },
        }),
      ],
    })

    expect(extractLineClasses(html)).toEqual([
      'line plus',
      'line dotted',
      'line long',
      'line short',
      'line',
    ])
  })

  it('supports zeroIndexed mode', async () => {
    const html = await codeToHtml(sampleCode, {
      lang: 'ts',
      theme: 'github-dark',
      meta: { __raw: 'mark={0,2-3}' },
      transformers: [
        transformerMetaMap({
          classMap: { mark: 'marked' },
          zeroIndexed: true,
        }),
      ],
    })

    expect(extractLineClasses(html)).toEqual([
      'line marked',
      'line',
      'line marked',
      'line marked',
      'line',
    ])
  })

  it('ignores empty classMap, missing meta, out-of-range lines, and malformed ranges', async () => {
    const emptyMapHtml = await codeToHtml(sampleCode, {
      lang: 'ts',
      theme: 'github-dark',
      meta: { __raw: '={1} add={2}' },
      transformers: [
        transformerMetaMap({
          classMap: {},
          classActivePre: 'should-not-appear',
        }),
      ],
    })
    expect(emptyMapHtml).not.toContain('should-not-appear')

    const outOfRangeHtml = await codeToHtml(sampleCode, {
      lang: 'ts',
      theme: 'github-dark',
      meta: { __raw: 'mark={0,99,5-2,1-}' },
      transformers: [
        transformerMetaMap({
          classMap: { mark: 'marked' },
          classActivePre: 'has-marked',
          classActiveCode: 'has-marked-code',
        }),
      ],
    })
    expect(extractLineClasses(outOfRangeHtml)).toEqual([
      'line',
      'line',
      'line',
      'line',
      'line',
    ])
    expect(outOfRangeHtml).not.toContain('has-marked')
    expect(outOfRangeHtml).not.toContain('has-marked-code')
  })

  it('safely reuses the same transformer instance across multiple calls', async () => {
    const transformer = transformerMetaMap({
      classMap: { mark: 'marked' },
      classActivePre: 'has-marked',
    })

    const first = await codeToHtml(sampleCode, {
      lang: 'ts',
      theme: 'github-dark',
      meta: { __raw: 'mark={1}' },
      transformers: [transformer],
    })
    const second = await codeToHtml(sampleCode, {
      lang: 'ts',
      theme: 'github-dark',
      meta: { __raw: 'mark={3}' },
      transformers: [transformer],
    })
    const third = await codeToHtml(sampleCode, {
      lang: 'ts',
      theme: 'github-dark',
      transformers: [transformer],
    })

    expect(extractLineClasses(first)).toEqual([
      'line marked',
      'line',
      'line',
      'line',
      'line',
    ])
    expect(extractLineClasses(second)).toEqual([
      'line',
      'line',
      'line marked',
      'line',
      'line',
    ])
    expect(extractLineClasses(third)).toEqual(['line', 'line', 'line', 'line', 'line'])
    expect(third).not.toContain('has-marked')
  })

  it('works on comment-less languages like json', async () => {
    const json = '{\n  "name": "shiki",\n  "version": "4.0.0"\n}'
    const html = await codeToHtml(json, {
      lang: 'json',
      theme: 'github-dark',
      meta: { __raw: 'add={3}' },
      transformers: [
        transformerMetaDiff(),
      ],
    })

    expect(extractLineClasses(html)).toEqual([
      'line',
      'line',
      'line diff add',
      'line',
    ])
    expect(html).toContain('has-diff')
  })
})

describe('meta presets', () => {
  it('transformerMetaDiff marks add and remove lines (not ins/del)', async () => {
    const html = await codeToHtml(sampleCode, {
      lang: 'ts',
      theme: 'github-dark',
      meta: { __raw: 'add={2,4-5} remove={1} ins={3} del={3}' },
      transformers: [
        transformerMetaDiff({
          classActiveCode: 'has-diff-code',
        }),
      ],
    })

    expect(extractLineClasses(html)).toEqual([
      'line diff remove',
      'line diff add',
      'line',
      'line diff add',
      'line diff add',
    ])
    expect(html).toContain('class="shiki github-dark has-diff"')
    expect(html).toContain('<code class="has-diff-code">')
  })

  it('transformerMetaDiff supports custom classes and zeroIndexed', async () => {
    const html = await codeToHtml(sampleCode, {
      lang: 'ts',
      theme: 'github-dark',
      meta: { __raw: 'add={0} remove={1}' },
      transformers: [
        transformerMetaDiff({
          classLineAdd: 'added',
          classLineRemove: 'removed',
          classActivePre: '',
          zeroIndexed: true,
        }),
      ],
    })

    expect(extractLineClasses(html)).toEqual([
      'line added',
      'line removed',
      'line',
      'line',
      'line',
    ])
    expect(html).not.toContain('has-diff')
  })

  it('transformerMetaFocus marks focused lines', async () => {
    const html = await codeToHtml(sampleCode, {
      lang: 'ts',
      theme: 'github-dark',
      meta: { __raw: 'focus={2-3}' },
      transformers: [
        transformerMetaFocus({
          classActiveCode: 'has-focused-code',
        }),
      ],
    })

    expect(extractLineClasses(html)).toEqual([
      'line',
      'line focused',
      'line focused',
      'line',
      'line',
    ])
    expect(html).toContain('class="shiki github-dark has-focused"')
    expect(html).toContain('<code class="has-focused-code">')
  })

  it('transformerMetaErrorLevel marks error, warning, and info lines', async () => {
    const html = await codeToHtml(sampleCode, {
      lang: 'ts',
      theme: 'github-dark',
      meta: { __raw: 'error={1} warning={2-3} info={5}' },
      transformers: [
        transformerMetaErrorLevel({
          classActiveCode: 'has-error-code',
        }),
      ],
    })

    expect(extractLineClasses(html)).toEqual([
      'line highlighted error',
      'line highlighted warning',
      'line highlighted warning',
      'line',
      'line highlighted info',
    ])
    expect(html).toContain('class="shiki github-dark has-highlighted"')
    expect(html).toContain('<code class="has-error-code">')
  })

  it('coexists cleanly with transformerMetaHighlight without cross-matching', async () => {
    const sevenLines = [
      'line 1',
      'line 2',
      'line 3',
      'line 4',
      'line 5',
      'line 6',
      'line 7',
    ].join('\n')

    const html = await codeToHtml(sevenLines, {
      lang: 'txt',
      theme: 'github-dark',
      meta: { __raw: '{1} add={2} remove={3} focus={4} error={5} warning={6} info={7}' },
      transformers: [
        transformerMetaHighlight(),
        transformerMetaDiff(),
        transformerMetaFocus(),
        transformerMetaErrorLevel(),
      ],
    })

    expect(extractLineClasses(html)).toEqual([
      'line highlighted',
      'line diff add',
      'line diff remove',
      'line focused',
      'line highlighted error',
      'line highlighted warning',
      'line highlighted info',
    ])
    expect(html).toContain('class="shiki github-dark has-diff has-focused has-highlighted"')

    // When only add={2} is present, transformerMetaHighlight must NOT highlight line 2
    const diffOnlyHtml = await codeToHtml(sampleCode, {
      lang: 'ts',
      theme: 'github-dark',
      meta: { __raw: 'add={2}' },
      transformers: [
        transformerMetaHighlight(),
        transformerMetaDiff(),
      ],
    })
    expect(extractLineClasses(diffOnlyHtml)).toEqual([
      'line',
      'line diff add',
      'line',
      'line',
      'line',
    ])
  })
})
