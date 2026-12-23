import { INITIAL } from '@shikijs/vscode-textmate'
import { createHighlighter } from 'shiki'
import { describe, expect, it } from 'vitest'
import { TokenizerState } from '../src/tokenizer'

describe('tokenizer state equality', () => {
  it('considers a state and its clone equal in both directions', () => {
    const state = new TokenizerState(INITIAL)
    const clone = state.clone()

    expect(state.equals(clone)).toBe(true)
    expect(clone.equals(state)).toBe(true)
  })

  it('recognizes equivalent rule stacks after a number changes', async () => {
    using highlighter = await createHighlighter({
      langs: ['typescript'],
      themes: ['github-dark'],
    })
    const grammar = highlighter.getLanguage('typescript')
    const before = new TokenizerState(grammar.tokenizeLine2('const v1 = 0', INITIAL).ruleStack)
    const after = new TokenizerState(grammar.tokenizeLine2('const v1 = 1', INITIAL).ruleStack)

    expect(before.ruleStack).not.toBe(after.ruleStack)
    expect(before.equals(after)).toBe(true)
  })

  it('distinguishes entering and leaving a multiline comment', async () => {
    using highlighter = await createHighlighter({
      langs: ['typescript'],
      themes: ['github-dark'],
    })
    const grammar = highlighter.getLanguage('typescript')
    const before = new TokenizerState(grammar.tokenizeLine2('const v1 = 0', INITIAL).ruleStack)
    const inside = new TokenizerState(grammar.tokenizeLine2('/*', before.ruleStack).ruleStack)
    const after = new TokenizerState(grammar.tokenizeLine2('*/', inside.ruleStack).ruleStack)

    expect(before.equals(inside)).toBe(false)
    expect(inside.equals(after)).toBe(false)
    expect(before.equals(after)).toBe(true)
  })

  it('preserves the next line anchor even under a nested rule', async () => {
    using highlighter = await createHighlighter({
      langs: [
        {
          name: 'anchor',
          scopeName: 'source.anchor',
          repository: {},
          patterns: [
            {
              begin: 'foo\\n?',
              end: 'bar',
              patterns: [
                { match: '\\Gbaz', name: 'keyword.control' },
                { begin: '<', end: '>' },
              ],
            },
          ],
        },
      ],
      themes: ['github-dark'],
    })
    const grammar = highlighter.getLanguage('anchor')
    const anchored = new TokenizerState(grammar.tokenizeLine2('foo', INITIAL).ruleStack)
    const unanchored = new TokenizerState(grammar.tokenizeLine2('foo ', INITIAL).ruleStack)
    expect(anchored.equals(unanchored)).toBe(false)

    const nestedAnchored = new TokenizerState(grammar.tokenizeLine2('<', anchored.ruleStack).ruleStack)
    const nestedUnanchored = new TokenizerState(grammar.tokenizeLine2('<', unanchored.ruleStack).ruleStack)
    expect(nestedAnchored.equals(nestedUnanchored)).toBe(false)
  })
})
