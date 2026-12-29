import type { LanguageRegistration, RegexEngine } from '@shikijs/types'
import { createJavaScriptRegexEngine } from '@shikijs/engine-javascript'
import { describe, expect, it } from 'vitest'
import { codeToTokensBase, createShikiPrimitive } from '../src'

// Every search costs a fixed amount of time, like a slow pattern on a long line
const SEARCH_COST_MS = 5

function createSlowEngine(options: { freezeScanner?: boolean } = {}): RegexEngine {
  const engine = createJavaScriptRegexEngine()
  return {
    ...engine,
    createScanner(patterns) {
      const scanner = engine.createScanner(patterns)
      const find = scanner.findNextMatchSync.bind(scanner)
      const slowScanner = {
        findNextMatchSync(string: Parameters<typeof find>[0], start: number, findOptions: Parameters<typeof find>[2]) {
          const end = performance.now() + SEARCH_COST_MS
          while (performance.now() < end) { /* busy wait */ }
          return find(string, start, findOptions)
        },
      }
      return options.freezeScanner
        ? Object.freeze(slowScanner)
        : slowScanner
    },
  }
}

// The whole line is one match, whose capture is tokenized again with `patterns` (`handleCaptures`)
const lang: LanguageRegistration = {
  name: 'captures',
  scopeName: 'source.captures',
  repository: {},
  patterns: [
    {
      match: '^(.*)$',
      captures: {
        1: {
          patterns: [
            { match: 'x', name: 'keyword.x' },
          ],
        },
      },
    },
  ],
}

const ITEMS = 400 // 400 searches in the capture, about 2 seconds without a limit
// `x` is highlighted and `y` is not, so every `x` is its own token
const unit = 'xy'
const line = unit.repeat(ITEMS)

function createPrimitive(engine: RegexEngine = createSlowEngine()) {
  return createShikiPrimitive({
    themes: [
      {
        name: 'test',
        type: 'dark',
        settings: [
          {
            settings: { foreground: '#ffffff' },
          },
          {
            scope: 'keyword.x',
            settings: { foreground: '#ff0000' },
          },
        ],
      },
    ],
    langs: [lang],
    engine,
  })
}

function tokenize(tokenizeTimeLimit: number, code = line, engine?: RegexEngine) {
  const primitive = createPrimitive(engine)
  const start = performance.now()
  const tokens = codeToTokensBase(primitive, code, {
    lang: 'captures',
    theme: 'test',
    tokenizeTimeLimit,
  })
  return { tokens, elapsed: performance.now() - start }
}

describe('tokenizeTimeLimit', () => {
  it('stops retokenizing captures when the limit is reached', () => {
    const { tokens, elapsed } = tokenize(200)
    // Without the limit this takes ITEMS * SEARCH_COST_MS (2s)
    expect(elapsed).toBeLessThan(1200)
    // Tokens still cover the whole line, in order, without gaps
    expect(tokens[0].map(t => t.content).join('')).toBe(line)
    // Some captures were tokenized before the limit, and not all of them
    const highlighted = tokens[0].filter(t => t.color?.toLowerCase() === '#ff0000').length
    expect(highlighted).toBeGreaterThan(0)
    expect(highlighted).toBeLessThan(ITEMS)
  })

  it('tokenizes every capture when the limit is not reached', () => {
    const short = unit.repeat(10)
    const { tokens } = tokenize(5000, short)
    expect(tokens[0]).toHaveLength(20)
  })

  it('does not limit when `tokenizeTimeLimit` is 0', () => {
    const short = unit.repeat(30)
    const { tokens, elapsed } = tokenize(0, short)
    expect(tokens[0]).toHaveLength(60)
    expect(elapsed).toBeGreaterThanOrEqual(30 * SEARCH_COST_MS)
  })

  it('applies the limit to each line separately', () => {
    const { tokens, elapsed } = tokenize(200, `${line}\nxy\nxy`)
    expect(elapsed).toBeLessThan(1500)
    // Later lines are tokenized again with a fresh limit
    expect(tokens[1].map(t => t.content).join('')).toBe('xy')
    expect(tokens[2].map(t => t.content).join('')).toBe('xy')
  })

  it('reports `stoppedEarly` when the deadline triggers inside captures', () => {
    const grammar = createPrimitive().getLanguage('captures')
    const short = unit.repeat(10)

    expect(grammar.tokenizeLine(line, null, 100).stoppedEarly).toBe(true)
    expect(grammar.tokenizeLine2(line, null, 100).stoppedEarly).toBe(true)
    expect(grammar.tokenizeLine(short, null, 5000).stoppedEarly).toBe(false)
    expect(grammar.tokenizeLine2(short, null, 5000).stoppedEarly).toBe(false)
  })

  it('does not mutate scanners returned by the engine', () => {
    const { tokens, elapsed } = tokenize(200, line, createSlowEngine({ freezeScanner: true }))
    expect(elapsed).toBeLessThan(1200)
    expect(tokens[0].map(t => t.content).join('')).toBe(line)
  })
})
