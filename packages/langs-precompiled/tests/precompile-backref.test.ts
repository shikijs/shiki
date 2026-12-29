import { expect, it } from 'vitest'
import { traverseGrammarPatterns } from '../../../scripts/utils'
import { precompileGrammar } from '../scripts/precompile'

const isNode20andUp = process.version.replace(/^v/, '').split('.').map(Number)[0] >= 20
const HAS_BACK_REFERENCES = /\\\d/

it.runIf(isNode20andUp)('keeps end/while backreference patterns as raw source', async () => {
  const grammars = [
    await import('@shikijs/langs/python').then(m => m.default.at(-1)!),
    await import('@shikijs/langs/markdown').then(m => m.default.at(-1)!),
    await import('@shikijs/langs/perl').then(m => m.default.at(-1)!),
  ]

  const uncompiledByType = new Set<string>()
  const compiledBackrefTypes = new Set<string>()
  const uncompiledPython: string[] = []

  for (const grammar of grammars) {
    const originalPatterns: string[] = []
    traverseGrammarPatterns(grammar, (pattern) => {
      if (typeof pattern === 'string')
        originalPatterns.push(pattern)
    })

    const precompiled = precompileGrammar(grammar)
    let compiled = 0
    let uncompiled = 0
    let idx = 0

    traverseGrammarPatterns(precompiled, (pattern, type) => {
      const original = originalPatterns[idx++]
      const hasBackref = HAS_BACK_REFERENCES.test(original)
      if ((type === 'end' || type === 'while') && hasBackref) {
        expect(pattern, `${grammar.name} ${type}: ${original}`).toBe(original)
        uncompiledByType.add(type)
        uncompiled++
        if (grammar.name === 'python')
          uncompiledPython.push(pattern)
      }
      else {
        expect(pattern, `${grammar.name} ${type}: ${original}`).toBeInstanceOf(RegExp)
        if (hasBackref && (type === 'match' || type === 'begin'))
          compiledBackrefTypes.add(type)
        compiled++
      }
    })

    expect(compiled).toBeGreaterThan(uncompiled)
  }

  // Python docstring `end` pattern references the quote captured by `begin`.
  expect(uncompiledPython).toContain('(\\1)')
  expect(uncompiledByType).toEqual(new Set(['end', 'while']))
  expect(compiledBackrefTypes).toEqual(new Set(['match', 'begin']))
})
