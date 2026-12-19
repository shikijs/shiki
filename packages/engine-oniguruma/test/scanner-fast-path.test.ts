import { describe, expect, it } from 'vitest'
// eslint-disable-next-line antfu/no-import-dist
import { wasmBinaryPromise } from '../dist/wasm-inlined.mjs'
import { createOnigurumaEngine } from '../src'

describe('oniguruma fast paths', async () => {
  const engine = await createOnigurumaEngine(wasmBinaryPromise)

  it('handles pure-literal scanners with duplicates and plain strings', () => {
    const scanner = engine.createScanner(['=>', ';', '=>', '\\/\\*'])
    // Match after startPosition
    expect(scanner.findNextMatchSync('  => ;', 0, 0)).toEqual({
      index: 0,
      captureIndices: [
        { start: 2, end: 4, length: 2 },
      ],
    })
    // Match at startPosition
    expect(scanner.findNextMatchSync('  => ;', 5, 0)).toEqual({
      index: 1,
      captureIndices: [
        { start: 5, end: 6, length: 1 },
      ],
    })
    // No match
    expect(scanner.findNextMatchSync('hello', 0, 0)).toBeNull()
    scanner.dispose?.()
  })

  it('handles ASCII and multi-byte UTF-8 OnigStrings and duplicate regex patterns', () => {
    const scanner = engine.createScanner(['\\b(foo)\\b', '\\b(foo)\\b', '([0-9]+)'])
    // Plain JS string (creates temporary OnigString)
    expect(scanner.findNextMatchSync('bar foo 123', 0, 0)).toEqual({
      index: 0,
      captureIndices: [
        { start: 4, end: 7, length: 3 },
        { start: 4, end: 7, length: 3 },
      ],
    })
    // Multi-byte UTF-8 string (exercises UtfString fallback and UTF-8 offset conversion)
    const utf8Str = engine.createString('🎉 café foo 42')
    expect(scanner.findNextMatchSync(utf8Str, 0, 0)).toEqual({
      index: 0,
      captureIndices: [
        { start: 8, end: 11, length: 3 },
        { start: 8, end: 11, length: 3 },
      ],
    })
    utf8Str.dispose?.()
    scanner.dispose?.()
  })
})
