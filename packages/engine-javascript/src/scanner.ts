import type {
  PatternScanner,
  RegexEngineString,
} from '@shikijs/types'
import type { IOnigCaptureIndex, IOnigMatch } from '@shikijs/vscode-textmate'
import type { PatternPrefilter } from './prefilter'
import type { JavaScriptEngineString } from './string'
import { getPatternPrefilter } from './prefilter'
import { computeStringMask } from './string'

const MAX = 4294967295

export interface JavaScriptRegexScannerOptions {
  /**
   * Whether to allow invalid regex patterns.
   *
   * @default false
   */
  forgiving?: boolean

  /**
   * Cache for regex patterns.
   */
  cache?: Map<string, RegExp | Error> | null

  /**
   * Custom pattern to RegExp constructor.
   *
   * By default `oniguruma-to-es` is used.
   */
  regexConstructor?: (pattern: string) => RegExp
}

interface LastSearch {
  strId: number
  searchedFrom: number
  matchIndex: number // -1 for no match
  indices: RegExpIndicesArray | null
}

interface EmulatedRegExpRawOptions {
  strategy?: string | null
  hiddenCaptures?: number[]
  transfers?: unknown[]
  lazyCompile?: boolean
}

type MaybeEmulatedRegExp = RegExp & {
  rawOptions?: EmulatedRegExpRawOptions
}

// Sticky regexps and `EmulatedRegExp`s with a search strategy (how `oniguruma-to-es` emulates `\G`)
// depend on the exact start position, so their searches can't be reused
function isSearchCacheable(regexp: MaybeEmulatedRegExp): boolean {
  return !regexp.sticky && !regexp.rawOptions?.strategy
}

// Unwrap pure lazy-compile `EmulatedRegExp` wrappers (no strategy/hiddenCaptures/transfers) into
// native `RegExp` instances on first use to eliminate JS wrapper overhead in `#execCore`.
function isPureLazyWrapper(regexp: MaybeEmulatedRegExp): boolean {
  if (regexp.constructor === RegExp)
    return false
  const opts = regexp.rawOptions
  if (!opts)
    return false
  return !opts.strategy
    && (!opts.hiddenCaptures || opts.hiddenCaptures.length === 0)
    && (!opts.transfers || opts.transfers.length === 0)
}

function toResult(index: number, indices: RegExpIndicesArray): IOnigMatch {
  const len = indices.length
  if (len === 1) {
    const ind0 = indices[0]
    if (ind0 != null) {
      return {
        index,
        captureIndices: [
          {
            start: ind0[0],
            end: ind0[1],
            length: ind0[1] - ind0[0],
          },
        ],
      }
    }
  }
  const captureIndices: IOnigCaptureIndex[] = []
  for (let i = 0; i < len; i++) {
    const indice = indices[i]
    if (indice == null) {
      captureIndices[i] = {
        start: MAX,
        end: MAX,
        length: 0,
      }
    }
    else {
      captureIndices[i] = {
        start: indice[0],
        end: indice[1],
        length: indice[1] - indice[0],
      }
    }
  }
  return {
    index,
    captureIndices,
  }
}

// Shared per-RegExp line search cache so multiple scanners sharing the same RegExp
// (e.g. when TextMate pushes/pops rules on the same line) reuse previous match results.
const sharedLastSearches = new WeakMap<RegExp, LastSearch>()
const unwrappedRegexps = new WeakMap<RegExp, RegExp>()

export class JavaScriptScanner implements PatternScanner {
  regexps: (RegExp | null)[]

  /**
   * Deduplicated active pattern slots for fast scanning.
   * Identical patterns later in the list can never beat an earlier identical pattern.
   */
  private activeIndices: number[]
  private activeRegexps: RegExp[]
  private activeUnwrap: boolean[]
  private activeCaches: (LastSearch | null)[]
  private activePrefilters: (PatternPrefilter | null)[]
  private usePrefilter: boolean

  /**
   * Per-line live-pattern list: after a full scan of `strId`, tracks only the patterns
   * that had a match (or are non-cacheable) so subsequent calls on the same line skip dead patterns.
   */
  private liveList: Int32Array | null
  private liveStrId = 0
  private liveFrom = 0
  private liveCount = 0
  private hasLiveList = false

  constructor(
    public patterns: (string | RegExp)[],
    public options: JavaScriptRegexScannerOptions = {},
  ) {
    const {
      forgiving = false,
      cache,
      regexConstructor,
    } = options

    if (!regexConstructor) {
      throw new Error('Option `regexConstructor` is not provided')
    }

    let hasStringPattern = false
    this.regexps = patterns.map((p) => {
      if (typeof p !== 'string') {
        return p
      }
      hasStringPattern = true
      // Cache
      const cached = cache?.get(p)
      if (cached) {
        if (cached instanceof RegExp) {
          return cached
        }
        if (forgiving)
          return null
        throw cached
      }
      try {
        const regex = regexConstructor(p)
        cache?.set(p, regex)
        return regex
      }
      catch (e) {
        cache?.set(p, e as Error)
        if (forgiving)
          return null
        throw e
      }
    })

    // Only bypass `RegExp.exec` via prefiltering/exact-literal fast paths for grammar scanners
    // (multiple patterns or compiled string patterns), keeping tiny direct RegExp[] test scanners transparent.
    this.usePrefilter = hasStringPattern || this.regexps.length > 3

    const seen = new Set<RegExp>()
    const activeIndices: number[] = []
    const activeRegexps: RegExp[] = []
    const activeUnwrap: boolean[] = []
    const activeCaches: (LastSearch | null)[] = []
    const activePrefilters: (PatternPrefilter | null)[] = []

    for (let i = 0; i < this.regexps.length; i++) {
      const regexp = this.regexps[i] as MaybeEmulatedRegExp | null
      if (!regexp || seen.has(regexp))
        continue
      seen.add(regexp)
      activeIndices.push(i)
      activeRegexps.push(regexp)
      activeUnwrap.push(this.usePrefilter && isPureLazyWrapper(regexp))

      if (isSearchCacheable(regexp)) {
        if (this.usePrefilter) {
          let last = sharedLastSearches.get(regexp)
          if (!last) {
            last = {
              strId: 0,
              searchedFrom: 0,
              matchIndex: -1,
              indices: null,
            }
            sharedLastSearches.set(regexp, last)
          }
          activeCaches.push(last)
          activePrefilters.push(getPatternPrefilter(regexp))
        }
        else {
          activeCaches.push({
            strId: 0,
            searchedFrom: 0,
            matchIndex: -1,
            indices: null,
          })
          activePrefilters.push(null)
        }
      }
      else {
        activeCaches.push(null)
        activePrefilters.push(null)
      }
    }

    this.activeIndices = activeIndices
    this.activeRegexps = activeRegexps
    this.activeUnwrap = activeUnwrap
    this.activeCaches = activeCaches
    this.activePrefilters = activePrefilters
    this.liveList = this.usePrefilter && activeRegexps.length > 8
      ? new Int32Array(activeRegexps.length)
      : null
  }

  findNextMatchSync(string: string | RegexEngineString, startPosition: number, _options: number): IOnigMatch | null {
    const isStringObj = typeof string !== 'string'
    const str = isStringObj ? string.content : string
    const strObj = isStringObj ? (string as JavaScriptEngineString) : null
    // No id (plain string or a string from another engine): never reuse
    const strId = strObj?.id || 0

    const canPrefilter = this.usePrefilter && strId !== 0

    let m0 = ~0
    let m1 = ~0
    let m2 = ~0
    let m3 = ~0
    let lm2 = ~0
    let lm3 = ~0
    let isAscii = false

    if (canPrefilter && strObj) {
      if (!strObj._maskComputed)
        computeStringMask(strObj)
      m0 = strObj._m0!
      m1 = strObj._m1!
      m2 = strObj._m2!
      m3 = strObj._m3!
      lm2 = strObj._lm2!
      lm3 = strObj._lm3!
      isAscii = strObj._isAscii!
    }

    const activeIndices = this.activeIndices
    const activeRegexps = this.activeRegexps
    const activeCaches = this.activeCaches
    const activePrefilters = this.activePrefilters
    const count = activeRegexps.length

    const useLive = canPrefilter && this.hasLiveList && this.liveStrId === strId && this.liveFrom <= startPosition
    const iterLen = useLive ? this.liveCount : count
    const liveList = this.liveList
    const buildLive = canPrefilter && !useLive && liveList !== null
    let newLiveCount = 0

    let bestIndex = -1
    let bestMatchIndex = 0
    let bestIndices: RegExpIndicesArray | null = null
    let bestExactLen = 0

    for (let iter = 0; iter < iterLen; iter++) {
      const k = useLive ? liveList![iter] : iter
      const meta = canPrefilter ? activePrefilters[k] : null

      // Fast ASCII bitmask + exact-literal check (only apply ignoreCase fast paths on pure ASCII lines)
      if (meta && (!meta.ignoreCase || isAscii)) {
        const pm2 = meta.ignoreCase ? lm2 : m2
        const pm3 = meta.ignoreCase ? lm3 : m3
        if (
          (meta.reqMask0 & m0) !== meta.reqMask0
          || (meta.reqMask1 & m1) !== meta.reqMask1
          || (meta.reqMask2 & pm2) !== meta.reqMask2
          || (meta.reqMask3 & pm3) !== meta.reqMask3
        ) {
          continue
        }
        if (
          meta.hasAnyMask
          && (!meta.anyMaskAsciiOnly || isAscii)
          && (meta.anyMask0 & m0) === 0
          && (meta.anyMask1 & m1) === 0
          && (meta.anyMask2 & pm2) === 0
          && (meta.anyMask3 & pm3) === 0
        ) {
          continue
        }

        if (meta.exactLiteral !== null) {
          const target = meta.ignoreCase
            ? (strObj!._lower ??= str.toLowerCase())
            : str
          const idx = target.indexOf(meta.exactLiteral, startPosition)
          if (idx === -1)
            continue
          if (buildLive)
            liveList![newLiveCount++] = k
          if (idx === startPosition) {
            return {
              index: activeIndices[k],
              captureIndices: [
                {
                  start: idx,
                  end: idx + meta.exactLiteral.length,
                  length: meta.exactLiteral.length,
                },
              ],
            }
          }
          if (bestIndex === -1 || idx < bestMatchIndex) {
            bestIndex = activeIndices[k]
            bestMatchIndex = idx
            bestIndices = null
            bestExactLen = meta.exactLiteral.length
          }
          continue
        }
      }

      try {
        const last = strId ? activeCaches[k] : null
        let matchIndex: number
        let indices: RegExpIndicesArray | null

        // Still valid if it found nothing, or a match at or after the start position
        if (last && last.strId === strId && last.searchedFrom <= startPosition && (last.matchIndex === -1 || last.matchIndex >= startPosition)) {
          matchIndex = last.matchIndex
          indices = last.indices
        }
        else {
          let searchStart = startPosition
          let possible = true

          if (meta && (!meta.ignoreCase || isAscii)) {
            const target = meta.ignoreCase
              ? (strObj
                  ? (strObj._lower ??= str.toLowerCase())
                  : str.toLowerCase())
              : str

            if (meta.startLiteral !== null) {
              const lp = target.indexOf(meta.startLiteral, startPosition)
              if (lp === -1) {
                possible = false
              }
              else {
                if (bestIndex !== -1 && lp >= bestMatchIndex) {
                  // Cannot beat `bestMatchIndex`; skip executing now without polluting cache
                  if (buildLive)
                    liveList![newLiveCount++] = k
                  continue
                }
                searchStart = lp
              }
            }

            if (possible && meta.cnf.length > 0) {
              const cnf = meta.cnf
              for (let ci = 0; ci < cnf.length; ci++) {
                const clause = cnf[ci]
                if (clause.length === 1) {
                  if (!target.includes(clause[0], searchStart)) {
                    possible = false
                    break
                  }
                }
                else {
                  let any = false
                  for (let li = 0; li < clause.length; li++) {
                    if (target.includes(clause[li], searchStart)) {
                      any = true
                      break
                    }
                  }
                  if (!any) {
                    possible = false
                    break
                  }
                }
              }
            }
          }

          if (!possible) {
            matchIndex = -1
            indices = null
          }
          else {
            let regexp = activeRegexps[k]
            if (this.activeUnwrap[k]) {
              let native = unwrappedRegexps.get(regexp)
              if (!native) {
                native = new RegExp(regexp.source, regexp.flags)
                unwrappedRegexps.set(regexp, native)
              }
              activeRegexps[k] = native
              this.activeUnwrap[k] = false
              regexp = native
            }
            regexp.lastIndex = searchStart
            const match = regexp.exec(str)
            matchIndex = match
              ? match.index
              : -1
            indices = match ? match.indices! : null
          }

          if (last) {
            last.strId = strId
            last.searchedFrom = startPosition
            last.matchIndex = matchIndex
            last.indices = indices
          }
        }

        if (matchIndex === -1) {
          // Always keep non-cacheable patterns in liveList since their result depends on startPosition
          if (buildLive && !last)
            liveList![newLiveCount++] = k
          continue
        }

        if (buildLive)
          liveList![newLiveCount++] = k

        // If the match is at the start position, return it immediately
        if (matchIndex === startPosition) {
          return toResult(activeIndices[k], indices!)
        }
        // Otherwise, keep the closest one
        if (bestIndex === -1 || matchIndex < bestMatchIndex) {
          bestIndex = activeIndices[k]
          bestMatchIndex = matchIndex
          bestIndices = indices
          bestExactLen = 0
        }
      }
      catch (e) {
        if (this.options.forgiving)
          continue
        throw e
      }
    }

    if (buildLive) {
      this.liveStrId = strId
      this.liveFrom = startPosition
      this.liveCount = newLiveCount
      this.hasLiveList = true
    }

    if (bestIndex === -1)
      return null
    if (bestIndices === null) {
      return {
        index: bestIndex,
        captureIndices: [
          {
            start: bestMatchIndex,
            end: bestMatchIndex + bestExactLen,
            length: bestExactLen,
          },
        ],
      }
    }
    return toResult(bestIndex, bestIndices)
  }
}
