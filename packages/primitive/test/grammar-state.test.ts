import { describe, expect, it } from 'vitest'
import { GrammarState } from '../src/textmate/grammar-state'

describe('grammarState', () => {
  it('returns empty scopes for initial state and toJSON', () => {
    const state = GrammarState.initial('ts', ['vitesse-light', 'vitesse-dark'])

    expect(state.getScopes()).toEqual([])
    expect(state.getScopes('vitesse-dark')).toEqual([])
    expect(state.toJSON()).toEqual({
      lang: 'ts',
      theme: 'vitesse-light',
      themes: ['vitesse-light', 'vitesse-dark'],
      scopes: [],
    })
  })

  it('returns empty scopes when querying an unknown theme or empty theme list', () => {
    const state = GrammarState.initial('ts', 'vitesse-light')
    expect(state.getScopes('non-existent-theme')).toEqual([])

    const empty = GrammarState.initial('ts', [])
    expect(empty.getScopes()).toEqual([])
    expect(empty.toJSON()).toEqual({
      lang: 'ts',
      theme: undefined,
      themes: [],
      scopes: [],
    })
  })
})
