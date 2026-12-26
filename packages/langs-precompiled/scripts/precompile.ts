import type { LanguageRegistration } from '@shikijs/types'
import type { GrammarPatternType } from '../../../scripts/utils'
import { traverseGrammarPatterns } from '../../../scripts/utils'
import { defaultJavaScriptRegexConstructor } from '../../engine-javascript/src/engine-compile'

// Matches vscode-textmate's `HAS_BACK_REFERENCES` check for `end`/`while` patterns
// that substitute captures from their matching `begin` pattern at highlight time.
const HAS_BACK_REFERENCES = /\\\d/

export function shouldSkipPrecompile(pattern: string, type: GrammarPatternType): boolean {
  return (type === 'end' || type === 'while') && HAS_BACK_REFERENCES.test(pattern)
}

export function precompileGrammar(grammar: LanguageRegistration): LanguageRegistration {
  const precompiled: LanguageRegistration = structuredClone(grammar)

  traverseGrammarPatterns(precompiled, (pattern, type) => {
    if (typeof pattern !== 'string')
      return pattern
    // Leave dynamic backreference patterns as raw Oniguruma source so vscode-textmate
    // can substitute `begin` captures before the JS engine transpiles them at runtime.
    if (shouldSkipPrecompile(pattern, type))
      return pattern
    return defaultJavaScriptRegexConstructor(pattern, {
      target: 'ES2024',
    })
  })

  return precompiled
}
