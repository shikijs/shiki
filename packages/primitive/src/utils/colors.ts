import type { ThemeRegistrationAny, TokenizeWithThemeOptions } from '@shikijs/types'

export function resolveColorReplacements(
  theme: ThemeRegistrationAny | string,
  options?: TokenizeWithThemeOptions,
): Record<string, string | undefined> {
  const themeReplacements = typeof theme === 'string'
    ? undefined
    : theme.colorReplacements
  const optReplacements = options?.colorReplacements
  if (!themeReplacements && !optReplacements)
    return {}
  // `applyColorReplacements` looks colors up lowercased, so normalize the
  // replacement keys the same way: hex colors are case-insensitive, and a
  // key copied from a theme (e.g. `#D8DEE9`) should still match.
  const replacements: Record<string, string | undefined> = {}
  if (themeReplacements) {
    for (const key in themeReplacements)
      replacements[key.toLowerCase()] = themeReplacements[key]
  }
  if (optReplacements) {
    const themeName = typeof theme === 'string'
      ? theme
      : theme.name
    for (const key in optReplacements) {
      const value = optReplacements[key]
      if (typeof value === 'string') {
        replacements[key.toLowerCase()] = value
      }
      else if (key === themeName) {
        for (const color in value)
          replacements[color.toLowerCase()] = value[color]
      }
    }
  }
  return replacements
}

export function applyColorReplacements(color: string, replacements?: Record<string, string | undefined>): string
export function applyColorReplacements(color?: string | undefined, replacements?: Record<string, string | undefined>): string | undefined
export function applyColorReplacements(color?: string, replacements?: Record<string, string | undefined>): string | undefined {
  if (!color)
    return color
  return replacements?.[color?.toLowerCase()] || color
}
