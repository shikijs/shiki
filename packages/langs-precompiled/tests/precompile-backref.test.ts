import { expect, it } from 'vitest'
import { traverseGrammarPatterns } from '../../../scripts/utils'
import { precompileGrammar, shouldSkipPrecompile } from '../scripts/precompile'

const isNode20andUp = process.version.replace(/^v/, '').split('.').map(Number)[0] >= 20

it.runIf(isNode20andUp)('keeps end/while backreference patterns as raw source', async () => {
  const grammar = await import('@shikijs/langs/python').then(m => m.default[0])
  const precompiled = precompileGrammar(grammar)

  const uncompiled: string[] = []
  let compiled = 0

  traverseGrammarPatterns(precompiled, (pattern, type) => {
    if (typeof pattern === 'string') {
      expect(shouldSkipPrecompile(pattern, type), `${type}: ${pattern}`).toBe(true)
      uncompiled.push(pattern)
    }
    else {
      compiled++
    }
  })

  // Python docstring `end` pattern references the quote captured by `begin`.
  expect(uncompiled).toContain('(\\1)')
  expect(compiled).toBeGreaterThan(uncompiled.length)
})
