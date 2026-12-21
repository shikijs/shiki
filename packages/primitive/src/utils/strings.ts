/**
 * Split a string into lines, each line preserves the line ending.
 *
 * @param code - The code string to split into lines
 * @param preserveEnding - Whether to preserve line endings in the result
 * @returns Array of tuples containing [line content, offset index]
 *
 * @example
 * ```ts
 * splitLines('hello\nworld', false)
 * // => [['hello', 0], ['world', 6]]
 *
 * splitLines('hello\nworld', true)
 * // => [['hello\n', 0], ['world', 6]]
 * ```
 */
export function splitLines(code: string, preserveEnding = false): [string, number][] {
  const len = code.length
  if (len === 0) {
    return [
      ['', 0],
    ]
  }

  const lines: [string, number][] = []
  let start = 0

  while (true) {
    const nl = code.indexOf('\n', start)
    if (nl === -1) {
      lines.push([
        code.slice(start),
        start,
      ])
      break
    }

    if (preserveEnding) {
      lines.push([
        code.slice(start, nl + 1),
        start,
      ])
    }
    else {
      const end = nl > start && code.charCodeAt(nl - 1) === 13
        ? nl - 1
        : nl
      lines.push([
        code.slice(start, end),
        start,
      ])
    }
    start = nl + 1
  }

  return lines
}
