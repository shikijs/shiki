function isTab(part: string): boolean {
  return part === '\t'
}

function isSpace(part: string): boolean {
  return part === ' ' || part === '\t'
}

export function separateContinuousSpaces(inputs: string[]): string[] {
  const result: string[] = []
  let current = ''

  function bump(): void {
    if (current.length)
      result.push(current)
    current = ''
  }

  inputs.forEach((part, idx) => {
    if (isTab(part)) {
      bump()
      result.push(part)
    }
    else if (isSpace(part) && (isSpace(inputs[idx - 1]) || isSpace(inputs[idx + 1]))) {
      bump()
      result.push(part)
    }
    else {
      current += part
    }
  })

  bump()

  return result
}

export function splitSpaces(
  parts: string[],
  type: 'all' | 'boundary' | 'trailing' | 'leading',
  renderContinuousSpaces = true,
): string[] {
  if (type === 'all')
    return parts
  let leftCount = 0
  let rightCount = 0
  if (type === 'boundary' || type === 'leading') {
    for (let i = 0; i < parts.length; i++) {
      if (isSpace(parts[i]))
        leftCount++
      else
        break
    }
  }
  if (type === 'boundary' || type === 'trailing') {
    for (let i = parts.length - 1; i >= leftCount; i--) {
      if (isSpace(parts[i]))
        rightCount++
      else
        break
    }
  }

  const middle = parts.slice(leftCount, parts.length - rightCount)

  return [
    ...parts.slice(0, leftCount),
    ...(renderContinuousSpaces
      ? separateContinuousSpaces(middle)
      : [
          middle.join(''),
        ]),
    ...parts.slice(parts.length - rightCount),
  ]
}

export function parseMetaLineRanges(raw: string): number[] {
  return raw
    .split(',')
    .flatMap((v) => {
      const parts = v.split('-')
      if (parts.length === 1) {
        const n = Number.parseInt(parts[0], 10)
        return Number.isNaN(n)
          ? []
          : [n]
      }
      if (parts.length === 2) {
        const start = Number.parseInt(parts[0], 10)
        const end = Number.parseInt(parts[1], 10)
        if (Number.isNaN(start) || Number.isNaN(end) || end < start)
          return []
        return Array.from({ length: end - start + 1 }, (_, i) => start + i)
      }
      return []
    })
}
