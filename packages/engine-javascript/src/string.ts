import type { RegexEngineString } from '@shikijs/types'

/**
 * String with an `id`, so scanners can reuse searches on it (like `OnigString`).
 * Also carries lazily computed 128-bit ASCII character presence bitmasks for fast prefiltering.
 */
export interface JavaScriptEngineString extends RegexEngineString {
  readonly id: number
  /** @internal */
  _maskComputed?: boolean
  /** @internal */
  _isAscii?: boolean
  /** @internal */
  _m0?: number
  /** @internal */
  _m1?: number
  /** @internal */
  _m2?: number
  /** @internal */
  _m3?: number
  /** @internal */
  _lm2?: number
  /** @internal */
  _lm3?: number
  /** @internal */
  _lower?: string
}

let lastStringId = 0

export function createJavaScriptEngineString(content: string): JavaScriptEngineString {
  return {
    content,
    id: ++lastStringId,
  }
}

export function computeStringMask(strObj: JavaScriptEngineString): void {
  const str = strObj.content
  let m0 = 0
  let m1 = 0
  let m2 = 0
  let m3 = 0
  let isAscii = true
  for (let i = 0, l = str.length; i < l; i++) {
    const c = str.charCodeAt(i)
    if (c < 64) {
      if (c < 32)
        m0 |= 1 << c
      else
        m1 |= 1 << (c - 32)
    }
    else if (c < 128) {
      if (c < 96)
        m2 |= 1 << (c - 64)
      else
        m3 |= 1 << (c - 96)
    }
    else {
      isAscii = false
    }
  }
  // Fold A-Z (bits 1..26 of m2 = ASCII 65..90) into a-z (bits 1..26 of m3 = ASCII 97..122)
  const upperBits = m2 & 0x07FFFFFE
  strObj._m0 = m0
  strObj._m1 = m1
  strObj._m2 = m2
  strObj._m3 = m3
  strObj._lm2 = m2 & ~upperBits
  strObj._lm3 = m3 | upperBits
  strObj._isAscii = isAscii
  strObj._maskComputed = true
}
