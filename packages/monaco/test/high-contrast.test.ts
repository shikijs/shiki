import { createHighlighter } from 'shiki'
import { describe, expect, it } from 'vitest'
import { textmateThemeToMonacoTheme } from '../src/index'

describe('monaco theme conversion', () => {
  it.each([
    {
      name: 'github-dark-high-contrast',
      base: 'hc-black',
      background: '#3d444d',
      commentForeground: '9198a1',
    },
    {
      name: 'github-light-high-contrast',
      base: 'hc-light',
      background: '#25292e',
      commentForeground: '59636e',
    },
  ] as const)('uses the $base base for $name and preserves its colors and rules', async ({ name, base, background, commentForeground }) => {
    using highlighter = await createHighlighter({
      themes: [name],
      langs: [],
    })

    const theme = highlighter.getTheme(name)
    const converted = textmateThemeToMonacoTheme(theme)

    expect(converted.base).toBe(base)
    expect(converted.inherit).toBe(false)
    expect(converted.colors['editor.selectionForeground']).toBe('#ffffff')
    expect(converted.colors['editor.selectionBackground']).toBe(background)
    expect(converted.rules).toContainEqual(expect.objectContaining({
      token: 'comment',
      foreground: commentForeground,
    }))
  })

  it('keeps ordinary bases, including when selection foreground is defined', async () => {
    using highlighter = await createHighlighter({
      themes: ['github-dark', 'github-light', 'rose-pine'],
      langs: [],
    })

    expect(textmateThemeToMonacoTheme(highlighter.getTheme('github-dark')).base).toBe('vs-dark')
    expect(textmateThemeToMonacoTheme(highlighter.getTheme('github-light')).base).toBe('vs')

    const rosePine = highlighter.getTheme('rose-pine')
    expect(rosePine.colors?.['editor.selectionForeground']).toBeDefined()
    expect(textmateThemeToMonacoTheme(rosePine).base).toBe('vs-dark')
  })

  it('recognizes case variants of the canonical theme name', async () => {
    using highlighter = await createHighlighter({
      themes: ['github-dark-high-contrast'],
      langs: [],
    })
    const theme = highlighter.getTheme('github-dark-high-contrast')
    expect(textmateThemeToMonacoTheme({ ...theme, name: 'GitHub-Dark-HIGH-CONTRAST' }).base).toBe('hc-black')
    expect(textmateThemeToMonacoTheme({ ...theme, name: 'GitHub-Dark-Contrast' }).base).toBe('vs-dark')
  })
})
