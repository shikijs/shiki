import { expect, it } from 'vitest'
import { applyColorReplacements, resolveColorReplacements } from './colors'

it('resolveColorReplacements', async () => {
  expect(resolveColorReplacements('nord', {
    colorReplacements: {
      '#000000': '#ffffff',
      'nord': {
        '#000000': '#222222',
        '#abcabc': '#defdef',
        '#ffffff': '#111111',
      },
      'other': {
        '#000000': '#444444',
        '#ffffff': '#333333',
      },
      '#ffffff': '#000000',
    },
  })).toEqual(
    {
      '#abcabc': '#defdef',
      '#000000': '#222222',
      '#ffffff': '#000000',
    },
  )
})

it('resolveColorReplacements matches color keys case-insensitively', () => {
  const replacements = resolveColorReplacements(
    { name: 'nord', colorReplacements: { '#D8DEE9': '#000000' } } as any,
    {
      colorReplacements: {
        '#ABCABC': '#111111',
        'nord': { '#ECEFF4': '#222222' },
      },
    },
  )
  expect(applyColorReplacements('#d8dee9', replacements)).toBe('#000000')
  expect(applyColorReplacements('#abcabc', replacements)).toBe('#111111')
  expect(applyColorReplacements('#ECEFF4', replacements)).toBe('#222222')
})
