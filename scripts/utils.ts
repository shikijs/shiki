export type GrammarPatternType
  = | 'foldingStartMarker'
    | 'foldingStopMarker'
    | 'firstLineMatch'
    | 'match'
    | 'begin'
    | 'end'
    | 'while'

const PATTERN_KEYS: GrammarPatternType[] = [
  'foldingStartMarker',
  'foldingStopMarker',
  'firstLineMatch',
  'match',
  'begin',
  'end',
  'while',
]

export function traverseGrammarPatterns(
  a: any,
  callback: (pattern: string, type: GrammarPatternType) => any | void,
): void {
  if (Array.isArray(a)) {
    a.forEach((j: any) => {
      traverseGrammarPatterns(j, callback)
    })
    return
  }
  if (!a || typeof a !== 'object')
    return

  for (const key of PATTERN_KEYS) {
    if (a[key]) {
      const pattern = callback(a[key], key)
      if (pattern != null)
        a[key] = pattern
    }
  }
  if (a.patterns) {
    traverseGrammarPatterns(a.patterns, callback)
  }
  if (a.captures) {
    traverseGrammarPatterns(Object.values(a.captures), callback)
  }
  if (a.beginCaptures) {
    traverseGrammarPatterns(Object.values(a.beginCaptures), callback)
  }
  if (a.endCaptures) {
    traverseGrammarPatterns(Object.values(a.endCaptures), callback)
  }
  if (a.injections) {
    traverseGrammarPatterns(Object.values(a.injections), callback)
  }
  Object.values(a.repository || {}).forEach((j: any) => {
    traverseGrammarPatterns(j, callback)
  })
}
