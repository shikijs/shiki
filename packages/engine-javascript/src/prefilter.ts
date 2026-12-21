export type LiteralClause = string[]
export type LiteralCNF = LiteralClause[]

export interface PatternPrefilter {
  /** If non-null, pattern matches ONLY this exact literal with a single capture (group 0). */
  exactLiteral: string | null
  /** If non-null, any match MUST start with this exact literal at `match.index`. */
  startLiteral: string | null
  /** Whether the pattern is case-insensitive (`i` flag). For `true`, literals are ASCII-lowercased and only used on ASCII lines. */
  ignoreCase: boolean
  /** Conjunction of disjunctions of required substrings at `>= startPosition`. */
  cnf: LiteralCNF
  /** Required 128-bit ASCII char presence mask (bits 0..127). */
  reqMask0: number
  reqMask1: number
  reqMask2: number
  reqMask3: number
  /** Optional disjunction 128-bit ASCII char presence mask (at least one bit must be set). */
  anyMask0: number
  anyMask1: number
  anyMask2: number
  anyMask3: number
  hasAnyMask: boolean
  /** If true, `anyMask` came from a Unicode property (e.g. `\p{Upper}`, `\p{Nd}`) and is only valid on pure-ASCII lines. */
  anyMaskAsciiOnly: boolean
}

type Mask4 = [number, number, number, number]

function isAsciiString(str: string): boolean {
  for (let i = 0, len = str.length; i < len; i++) {
    if (str.charCodeAt(i) > 0x7F)
      return false
  }
  return str.length > 0
}

// Precomputed 128-bit ASCII masks for common Unicode character properties (exact on pure-ASCII strings)
const MASK_DIGIT: Mask4 = [0, 0x03FF0000, 0, 0] // '0'-'9' (48..57 -> bits 16..25 of m1)
const MASK_UPPER: Mask4 = [0, 0, 0x07FFFFFE, 0] // 'A'-'Z' (65..90 -> bits 1..26 of m2)
const MASK_LOWER: Mask4 = [0, 0, 0, 0x07FFFFFE] // 'a'-'z' (97..122 -> bits 1..26 of m3)
const MASK_AHEX: Mask4 = [0, 0x03FF0000, 0x0000007E, 0x0000007E] // 0-9, A-F, a-f

function addCharToMask(code: number, masks: Mask4): void {
  if (code < 64) {
    if (code < 32)
      masks[0] |= 1 << code
    else
      masks[1] |= 1 << (code - 32)
  }
  else if (code < 128) {
    if (code < 96)
      masks[2] |= 1 << (code - 64)
    else
      masks[3] |= 1 << (code - 96)
  }
}

function popcount32(x: number): number {
  x = x - ((x >>> 1) & 0x55555555)
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333)
  return (((x + (x >>> 4)) & 0x0F0F0F0F) * 0x01010101) >>> 24
}

function maskBitCount(m: Mask4): number {
  return popcount32(m[0]) + popcount32(m[1]) + popcount32(m[2]) + popcount32(m[3])
}

function orMasks(a: Mask4, b: Mask4): Mask4 {
  return [
    a[0] | b[0],
    a[1] | b[1],
    a[2] | b[2],
    a[3] | b[3],
  ]
}

function clauseScore(c: LiteralClause): number {
  let minLen = c[0].length
  for (let i = 1; i < c.length; i++) {
    if (c[i].length < minLen)
      minLen = c[i].length
  }
  return (10 - c.length) * 100 + minLen * 20
}

function bestClause(cnf: LiteralCNF): LiteralClause | null {
  if (cnf.length === 0)
    return null
  let best = cnf[0]
  let bestScore = clauseScore(best)
  for (let i = 1; i < cnf.length; i++) {
    const sc = clauseScore(cnf[i])
    if (sc > bestScore) {
      best = cnf[i]
      bestScore = sc
    }
  }
  return best
}

function mergeCNF(a: LiteralCNF, b: LiteralCNF): LiteralCNF {
  if (a.length === 0)
    return b
  if (b.length === 0)
    return a
  const out = a.slice()
  for (let bi = 0; bi < b.length; bi++) {
    const cb = b[bi]
    if (cb.length === 1) {
      const lit = cb[0]
      let subsumed = false
      for (let i = 0; i < out.length; i++) {
        if (out[i].length === 1) {
          if (out[i][0].includes(lit)) {
            subsumed = true
            break
          }
          if (lit.includes(out[i][0])) {
            out[i] = cb
            subsumed = true
            break
          }
        }
      }
      if (subsumed)
        continue
    }
    out.push(cb)
  }
  return out
}

const prefilterCache = new WeakMap<RegExp, PatternPrefilter>()

/**
 * Sound static analysis of a JS RegExp source to extract necessary substring/character conditions.
 * Never produces false negatives: if a pattern can match a string at `>= startPosition`, all
 * extracted conditions are guaranteed to hold.
 */
export function getPatternPrefilter(regexp: RegExp): PatternPrefilter {
  let cached = prefilterCache.get(regexp)
  if (cached)
    return cached

  cached = analyzePattern(regexp.source, regexp.ignoreCase)
  prefilterCache.set(regexp, cached)
  return cached
}

interface AnyClassInfo {
  mask: Mask4
  bits: number
  asciiOnly: boolean
}

function pickBestAny(a: AnyClassInfo | null, b: AnyClassInfo | null): AnyClassInfo | null {
  if (!a)
    return b
  if (!b)
    return a
  // Prefer smaller bitset (more selective character class, e.g. digits 10 bits < letters 52 bits)
  return b.bits < a.bits
    ? b
    : a
}

function analyzePattern(src: string, ignoreCase: boolean): PatternPrefilter {
  let pos = 0
  const len = src.length
  let hasNonLiteral = false
  let exactBuf = ''
  let bail = false

  function skipClass(): { chars: string[] | null, anyClass: AnyClassInfo | null } {
    pos++ // skip '['
    const negated = src[pos] === '^'
    let chars: string[] | null = negated
      ? null
      : []
    const mask: Mask4 | null = negated
      ? null
      : [0, 0, 0, 0]
    let validMask = !negated
    let depth = 1
    while (pos < len && depth > 0) {
      const c = src[pos]
      if (c === '\\') {
        pos++
        const esc = src[pos++]
        if (esc === undefined)
          break
        if (validMask) {
          if (esc === 'n') {
            addCharToMask(10, mask!)
            chars?.push('\n')
          }
          else if (esc === 'r') {
            addCharToMask(13, mask!)
            chars?.push('\r')
          }
          else if (esc === 't') {
            addCharToMask(9, mask!)
            chars?.push('\t')
          }
          else if (esc === 'f') {
            addCharToMask(12, mask!)
            chars?.push('\f')
          }
          else if (esc === 'v') {
            addCharToMask(11, mask!)
            chars?.push('\v')
          }
          else if (esc === 'd') {
            mask![1] |= MASK_DIGIT[1]
            chars = null
          }
          else if ('DsSwWpPxuc0123456789q'.includes(esc)) {
            validMask = false
            chars = null
          }
          else {
            const cc = esc.charCodeAt(0)
            if (cc < 128) {
              addCharToMask(cc, mask!)
              chars?.push(esc)
            }
            else {
              validMask = false
              chars = null
            }
          }
        }
        continue
      }
      if (c === '[') {
        depth++
        validMask = false
        chars = null
        pos++
        continue
      }
      if (c === ']') {
        depth--
        pos++
        continue
      }
      if ((c === '-' && src[pos + 1] === '-') || (c === '&' && src[pos + 1] === '&')) {
        validMask = false
        chars = null
        pos += 2
        continue
      }
      if (validMask) {
        if (src[pos + 1] === '-' && src[pos + 2] !== ']' && src[pos + 2] !== undefined) {
          if (src[pos + 2] !== '\\') {
            const lo = c.charCodeAt(0)
            const hi = src.charCodeAt(pos + 2)
            if (hi >= lo && hi < 128) {
              for (let cc = lo; cc <= hi; cc++)
                addCharToMask(cc, mask!)
              if (chars !== null && hi - lo <= 8) {
                for (let cc = lo; cc <= hi; cc++)
                  chars.push(String.fromCharCode(cc))
              }
              else {
                chars = null
              }
              pos += 3
              continue
            }
          }
          validMask = false
          chars = null
          pos++
          continue
        }
        const cc = c.charCodeAt(0)
        if (cc < 128) {
          addCharToMask(cc, mask!)
          if (chars !== null) {
            chars.push(c)
            if (chars.length > 8)
              chars = null
          }
        }
        else {
          validMask = false
          chars = null
        }
      }
      pos++
    }

    let uniqChars: string[] | null = null
    if (chars && chars.length > 0) {
      const uniq: string[] = []
      for (let i = 0; i < chars.length; i++) {
        if (!uniq.includes(chars[i]))
          uniq.push(chars[i])
      }
      if (uniq.length <= 6)
        uniqChars = uniq
    }

    let anyClass: AnyClassInfo | null = null
    if (validMask && mask) {
      if (ignoreCase) {
        // Fold A-Z into a-z for case-insensitive mask comparison
        const upperBits = mask[2] & 0x07FFFFFE
        mask[2] &= ~upperBits
        mask[3] |= upperBits
      }
      const bits = maskBitCount(mask)
      if (bits > 0 && bits <= 36)
        anyClass = { mask, bits, asciiOnly: ignoreCase }
    }

    return { chars: uniqChars, anyClass }
  }

  interface SeqResult {
    cnf: LiteralCNF
    prefix: string
    zeroWidth: boolean
    anyClass: AnyClassInfo | null
  }

  function anyClassFromResult(r: SeqResult): AnyClassInfo | null {
    if (r.anyClass)
      return r.anyClass
    // Also synthesize a single-char mask if a branch has a required ASCII literal (e.g. `0x` branch in number regex!)
    for (let i = 0; i < r.cnf.length; i++) {
      const cl = r.cnf[i]
      if (cl.length === 1) {
        const ch = cl[0].charCodeAt(0)
        if (ch < 128) {
          const m: Mask4 = [0, 0, 0, 0]
          addCharToMask(ignoreCase && ch >= 65 && ch <= 90
            ? ch + 32
            : ch, m)
          return { mask: m, bits: 1, asciiOnly: ignoreCase }
        }
      }
    }
    return null
  }

  function parseAlt(topLevel: boolean): SeqResult {
    const branches: SeqResult[] = [
      parseSeq(topLevel),
    ]
    while (pos < len && src[pos] === '|') {
      hasNonLiteral = true
      pos++
      branches.push(parseSeq(false))
    }
    if (bail) {
      return {
        cnf: [],
        prefix: '',
        zeroWidth: false,
        anyClass: null,
      }
    }
    if (branches.length === 1)
      return branches[0]

    let allZeroWidth = true
    for (let bi = 0; bi < branches.length; bi++) {
      if (!branches[bi].zeroWidth) {
        allZeroWidth = false
        break
      }
    }

    // Combine `anyClass` across all branches (OR of masks) if every branch has one!
    let combinedAny: AnyClassInfo | null = null
    const firstAny = anyClassFromResult(branches[0])
    if (firstAny) {
      let accMask = firstAny.mask
      let asciiOnly = firstAny.asciiOnly
      let allHaveAny = true
      for (let bi = 1; bi < branches.length; bi++) {
        const bAny = anyClassFromResult(branches[bi])
        if (!bAny) {
          allHaveAny = false
          break
        }
        accMask = orMasks(accMask, bAny.mask)
        if (bAny.asciiOnly)
          asciiOnly = true
      }
      if (allHaveAny) {
        const bits = maskBitCount(accMask)
        if (bits > 0 && bits <= 36)
          combinedAny = { mask: accMask, bits, asciiOnly }
      }
    }

    // First check for common single-literal clauses present in EVERY branch
    const common: LiteralCNF = []
    const b0 = branches[0].cnf
    for (let i = 0; i < b0.length; i++) {
      const c0 = b0[i]
      if (c0.length === 1) {
        const lit = c0[0]
        let inAll = true
        for (let bi = 1; bi < branches.length; bi++) {
          const bCnf = branches[bi].cnf
          let found = false
          for (let j = 0; j < bCnf.length; j++) {
            if (bCnf[j].length === 1 && bCnf[j][0].includes(lit)) {
              found = true
              break
            }
          }
          if (!found) {
            inAll = false
            break
          }
        }
        if (inAll)
          common.push(c0)
      }
    }
    if (common.length > 0) {
      return {
        cnf: common,
        prefix: '',
        zeroWidth: allZeroWidth,
        anyClass: combinedAny,
      }
    }

    const combined: string[] = []
    for (let bi = 0; bi < branches.length; bi++) {
      const bc = bestClause(branches[bi].cnf)
      if (!bc) {
        return {
          cnf: [],
          prefix: '',
          zeroWidth: allZeroWidth,
          anyClass: combinedAny,
        }
      }
      for (let li = 0; li < bc.length; li++) {
        if (!combined.includes(bc[li]))
          combined.push(bc[li])
        if (combined.length > 6) {
          return {
            cnf: [],
            prefix: '',
            zeroWidth: allZeroWidth,
            anyClass: combinedAny,
          }
        }
      }
    }
    return {
      cnf: combined.length > 0
        ? [combined]
        : [],
      prefix: '',
      zeroWidth: allZeroWidth,
      anyClass: combinedAny,
    }
  }

  function parseSeq(topLevel: boolean): SeqResult {
    let cnf: LiteralCNF = []
    let litBuf = ''
    let prefix = ''
    let prefixDone = false
    let allZeroWidth = true
    let bestAny: AnyClassInfo | null = null

    function flushLit(): void {
      if (litBuf.length > 0) {
        cnf = mergeCNF(cnf, [
          [litBuf],
        ])
        litBuf = ''
      }
    }

    while (pos < len && src[pos] !== '|' && src[pos] !== ')') {
      const ch = src[pos]
      let atomLit: string | null = null
      let atomCNF: LiteralCNF = []
      let atomPrefix = ''
      let atomZeroWidth = false
      let atomAny: AnyClassInfo | null = null

      if (ch === '(') {
        hasNonLiteral = true
        pos++
        if (src[pos] === '?') {
          pos++
          if (src[pos] === ':') {
            pos++
            const sub = parseAlt(false)
            atomCNF = sub.cnf
            atomPrefix = sub.prefix
            atomZeroWidth = sub.zeroWidth
            atomAny = sub.anyClass
          }
          else if (src[pos] === '=') {
            pos++
            const sub = parseAlt(false)
            atomCNF = sub.cnf
            atomAny = sub.anyClass
            atomZeroWidth = true
          }
          else if (src[pos] === '!') {
            pos++
            parseAlt(false)
            atomZeroWidth = true
          }
          else if (src[pos] === '<' && (src[pos + 1] === '=' || src[pos + 1] === '!')) {
            pos += 2
            parseAlt(false)
            atomZeroWidth = true
          }
          else if (src[pos] === '<') {
            const close = src.indexOf('>', pos + 1)
            pos = close >= 0
              ? close + 1
              : len
            const sub = parseAlt(false)
            atomCNF = sub.cnf
            atomPrefix = sub.prefix
            atomZeroWidth = sub.zeroWidth
            atomAny = sub.anyClass
          }
          else {
            const colon = src.indexOf(':', pos)
            if (colon >= 0) {
              pos = colon + 1
              parseAlt(false)
            }
            else {
              bail = true
              return {
                cnf: [],
                prefix: '',
                zeroWidth: false,
                anyClass: null,
              }
            }
          }
        }
        else {
          const sub = parseAlt(false)
          atomCNF = sub.cnf
          atomPrefix = sub.prefix
          atomZeroWidth = sub.zeroWidth
          atomAny = sub.anyClass
        }
        if (src[pos] === ')')
          pos++
      }
      else if (ch === '[') {
        hasNonLiteral = true
        const cls = skipClass()
        if (cls.chars)
          atomCNF = [cls.chars]
        atomAny = cls.anyClass
      }
      else if (ch === '\\') {
        pos++
        const esc = src[pos++]
        if (esc === undefined)
          break
        if (esc === 'b' || esc === 'B') {
          hasNonLiteral = true
          atomZeroWidth = true
        }
        else if (esc === 'd') {
          hasNonLiteral = true
          atomAny = { mask: MASK_DIGIT, bits: 10, asciiOnly: false }
        }
        else if ('DsSwW0123456789k'.includes(esc)) {
          hasNonLiteral = true
          if (esc >= '1' && esc <= '9') {
            while (pos < len && src[pos] >= '0' && src[pos] <= '9')
              pos++
          }
          else if (esc === '0') {
            while (pos < len && src[pos] >= '0' && src[pos] <= '7')
              pos++
          }
          else if (esc === 'k' && src[pos] === '<') {
            const close = src.indexOf('>', pos)
            pos = close >= 0
              ? close + 1
              : len
          }
        }
        else if (esc === 'p' || esc === 'P') {
          hasNonLiteral = true
          if (src[pos] === '{') {
            const close = src.indexOf('}', pos)
            if (esc === 'p' && close > pos) {
              const prop = src.slice(pos + 1, close)
              if (prop === 'Nd' || prop === 'Decimal_Number' || prop === 'N') {
                atomAny = { mask: MASK_DIGIT, bits: 10, asciiOnly: true }
              }
              else if (prop === 'Upper' || prop === 'Uppercase' || prop === 'Lu') {
                atomAny = !ignoreCase
                  ? { mask: MASK_UPPER, bits: 26, asciiOnly: true }
                  : null
              }
              else if (prop === 'Lower' || prop === 'Lowercase' || prop === 'Ll') {
                atomAny = !ignoreCase
                  ? { mask: MASK_LOWER, bits: 26, asciiOnly: true }
                  : null
              }
              else if (prop === 'AHex' || prop === 'ASCII_Hex_Digit') {
                atomAny = { mask: MASK_AHEX, bits: 22, asciiOnly: true }
              }
            }
            pos = close >= 0
              ? close + 1
              : len
          }
        }
        else if (esc === 'x') {
          const cp = Number.parseInt(src.slice(pos, pos + 2), 16)
          pos += 2
          if (!Number.isNaN(cp))
            atomLit = String.fromCharCode(cp)
        }
        else if (esc === 'u') {
          if (src[pos] === '{') {
            const close = src.indexOf('}', pos)
            const cp = Number.parseInt(src.slice(pos + 1, close), 16)
            pos = close + 1
            if (!Number.isNaN(cp))
              atomLit = String.fromCodePoint(cp)
          }
          else {
            const cp = Number.parseInt(src.slice(pos, pos + 4), 16)
            pos += 4
            if (!Number.isNaN(cp))
              atomLit = String.fromCharCode(cp)
          }
        }
        else if (esc === 'n') {
          atomLit = '\n'
        }
        else if (esc === 'r') {
          atomLit = '\r'
        }
        else if (esc === 't') {
          atomLit = '\t'
        }
        else if (esc === 'f') {
          atomLit = '\f'
        }
        else if (esc === 'v') {
          atomLit = '\v'
        }
        else if (esc === 'c') {
          hasNonLiteral = true
          pos++
        }
        else {
          atomLit = esc
        }
      }
      else if (ch === '^' || ch === '$') {
        hasNonLiteral = true
        atomZeroWidth = true
        pos++
      }
      else if (ch === '.') {
        hasNonLiteral = true
        pos++
      }
      else if (ch === '*' || ch === '+' || ch === '?') {
        hasNonLiteral = true
        pos++
        continue
      }
      else {
        pos++
        atomLit = ch
      }

      // Parse quantifier on this atom
      let optional = false
      let repeated = false
      if (pos < len) {
        const q = src[pos]
        if (q === '?' || q === '*') {
          hasNonLiteral = true
          optional = true
          repeated = true
          pos++
          if (src[pos] === '?')
            pos++
        }
        else if (q === '+') {
          hasNonLiteral = true
          repeated = true
          pos++
          if (src[pos] === '?')
            pos++
        }
        else if (q === '{') {
          const close = src.indexOf('}', pos)
          if (close > pos) {
            const m = /^(\d+)(?:,\d*)?$/.exec(src.slice(pos + 1, close))
            if (m) {
              hasNonLiteral = true
              repeated = true
              if (Number.parseInt(m[1], 10) === 0)
                optional = true
              pos = close + 1
              if (src[pos] === '?')
                pos++
            }
          }
        }
      }

      if (bail) {
        return {
          cnf: [],
          prefix: '',
          zeroWidth: false,
          anyClass: null,
        }
      }

      if (optional) {
        flushLit()
        if (!atomZeroWidth) {
          allZeroWidth = false
          prefixDone = true
        }
      }
      else if (atomLit !== null) {
        allZeroWidth = false
        litBuf += atomLit
        if (topLevel && !hasNonLiteral)
          exactBuf += atomLit
        if (!prefixDone) {
          prefix += atomLit
          if (repeated)
            prefixDone = true
        }
      }
      else {
        flushLit()
        if (atomCNF.length > 0)
          cnf = mergeCNF(cnf, atomCNF)
        if (atomAny)
          bestAny = pickBestAny(bestAny, atomAny)
        if (!atomZeroWidth) {
          allZeroWidth = false
          if (!prefixDone) {
            if (atomPrefix.length > 0) {
              prefix += atomPrefix
              prefixDone = true
            }
            else {
              prefixDone = true
            }
          }
        }
      }
    }

    flushLit()
    return {
      cnf,
      prefix,
      zeroWidth: allZeroWidth,
      anyClass: bestAny,
    }
  }

  const parsed = parseAlt(true)
  let cnf = bail
    ? []
    : parsed.cnf

  if (ignoreCase) {
    const cleanCNF: LiteralCNF = []
    for (let i = 0; i < cnf.length; i++) {
      const clause = cnf[i]
      if (clause.every(isAsciiString))
        cleanCNF.push(clause.map(s => s.toLowerCase()))
    }
    cnf = cleanCNF
  }

  const exactLiteral = (!bail && !hasNonLiteral && exactBuf.length > 0 && (!ignoreCase || isAsciiString(exactBuf)))
    ? (ignoreCase
        ? exactBuf.toLowerCase()
        : exactBuf)
    : null

  const startLiteral = (!bail && parsed.prefix.length > 0 && (!ignoreCase || isAsciiString(parsed.prefix)))
    ? (ignoreCase
        ? parsed.prefix.toLowerCase()
        : parsed.prefix)
    : null

  const reqMasks: Mask4 = [0, 0, 0, 0]
  let anyMasks: Mask4 = [0, 0, 0, 0]
  let hasAnyMask = false
  let anyMaskAsciiOnly = false

  cnf.sort((a, b) => clauseScore(b) - clauseScore(a))
  for (let i = 0; i < cnf.length; i++) {
    const clause = cnf[i]
    if (clause.length === 1) {
      const s = clause[0]
      for (let j = 0; j < s.length; j++) {
        const cc = s.charCodeAt(j)
        if (cc < 128)
          addCharToMask(cc, reqMasks)
      }
    }
    else if (!hasAnyMask && clause.every(s => s.length === 1 && s.charCodeAt(0) < 128)) {
      hasAnyMask = true
      for (let j = 0; j < clause.length; j++)
        addCharToMask(clause[j].charCodeAt(0), anyMasks)
    }
  }

  if (!bail && !hasAnyMask && parsed.anyClass) {
    hasAnyMask = true
    anyMasks = parsed.anyClass.mask
    anyMaskAsciiOnly = parsed.anyClass.asciiOnly
  }

  return {
    exactLiteral,
    startLiteral,
    ignoreCase,
    cnf,
    reqMask0: reqMasks[0],
    reqMask1: reqMasks[1],
    reqMask2: reqMasks[2],
    reqMask3: reqMasks[3],
    anyMask0: anyMasks[0],
    anyMask1: anyMasks[1],
    anyMask2: anyMasks[2],
    anyMask3: anyMasks[3],
    hasAnyMask,
    anyMaskAsciiOnly,
  }
}
