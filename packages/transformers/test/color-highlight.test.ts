import { codeToHtml } from 'shiki'
import { describe, expect, it } from 'vitest'
import {
  defaultGetForegroundColor,
  detectColorUsage,
  transformerColorHighlight,
} from '../src/color-highlight'
import { NAMED_COLORS } from '../src/shared/named-colors'

describe('detectColorUsage', () => {
  it('detects hex and functional colors', () => {
    expect(
      detectColorUsage(
        `
      .foo {
        color: #145953;
        background: #f0f0f0;
      }

      :root {
        --c-red-100: #ffcccc;
        --c-red-200: #ff9999;
        --c-red-300: #ff6666;
        --c-red-400: #ff3333;
        --c-red-500: #ff0000;
        --c-red-600: #cc0000;
        --c-red-700: #990000;

        --c-blue-1: rgb(204, 204, 255);
        --c-blue-2: rgb(153, 153, 255);
        --c-blue-3: rgb(102 102 255);
        --c-blue-4: rgb(204 51 255 / 50%);
        --c-blue-5: rgba(0, 0, 255, 1);
        --c-blue-6: rgba(0, 0, 255, .5);
        --c-blue-7: rgba(0, 0, 255, 0);
        --c-blue-8: hsl(210, 80%, 100%);
        --c-blue-9: hsl(240, 80%, 100%);
        --c-blue-10: hwb(240 0% 0%);
        --c-blue-11: lab(29.2345% 39.3825 20.0664);
        --c-blue-12: lch(29.2345% 44.2 27);
        --c-blue-13: oklab(40.1% 0.1143 0.045);
        --c-blue-14: oklch(40.1% 0.123 21.57);

        --invalid-1: rgb(1);
        --invalid-2: hsl(1243, 140%, 150%);
        --invalid-3: #14554;
      }
      `,
        'css',
      ),
    ).toMatchInlineSnapshot(`
      [
        {
          "color": "#145953",
          "end": 36,
          "start": 29,
        },
        {
          "color": "#f0f0f0",
          "end": 65,
          "start": 58,
        },
        {
          "color": "#ffcccc",
          "end": 118,
          "start": 111,
        },
        {
          "color": "#ff9999",
          "end": 148,
          "start": 141,
        },
        {
          "color": "#ff6666",
          "end": 178,
          "start": 171,
        },
        {
          "color": "#ff3333",
          "end": 208,
          "start": 201,
        },
        {
          "color": "#ff0000",
          "end": 238,
          "start": 231,
        },
        {
          "color": "#cc0000",
          "end": 268,
          "start": 261,
        },
        {
          "color": "#990000",
          "end": 298,
          "start": 291,
        },
        {
          "color": "rgb(204, 204, 255)",
          "end": 339,
          "start": 321,
        },
        {
          "color": "rgb(153, 153, 255)",
          "end": 379,
          "start": 361,
        },
        {
          "color": "rgb(102 102 255)",
          "end": 417,
          "start": 401,
        },
        {
          "color": "rgb(204 51 255 / 50%)",
          "end": 460,
          "start": 439,
        },
        {
          "color": "rgba(0, 0, 255, 1)",
          "end": 500,
          "start": 482,
        },
        {
          "color": "rgba(0, 0, 255, .5)",
          "end": 541,
          "start": 522,
        },
        {
          "color": "rgba(0, 0, 255, 0)",
          "end": 581,
          "start": 563,
        },
        {
          "color": "hsl(210, 80%, 100%)",
          "end": 622,
          "start": 603,
        },
        {
          "color": "hsl(240, 80%, 100%)",
          "end": 663,
          "start": 644,
        },
        {
          "color": "hwb(240 0% 0%)",
          "end": 700,
          "start": 686,
        },
        {
          "color": "lab(29.2345% 39.3825 20.0664)",
          "end": 752,
          "start": 723,
        },
        {
          "color": "lch(29.2345% 44.2 27)",
          "end": 796,
          "start": 775,
        },
        {
          "color": "oklab(40.1% 0.1143 0.045)",
          "end": 844,
          "start": 819,
        },
        {
          "color": "oklch(40.1% 0.123 21.57)",
          "end": 891,
          "start": 867,
        },
        {
          "color": "rgb(1)",
          "end": 921,
          "start": 915,
        },
        {
          "color": "hsl(1243, 140%, 150%)",
          "end": 965,
          "start": 944,
        },
      ]
    `)
  })

  it('detects 3, 4, 6, and 8 digit hex colors and ignores invalid lengths', () => {
    const usages = detectColorUsage('#f0a #f0a8 #ff00aa #ff00aa88 #12345 #1234567', 'js')
    expect(usages.map(u => u.color)).toEqual([
      '#f0a',
      '#f0a8',
      '#ff00aa',
      '#ff00aa88',
    ])
  })

  it('detects named colors in CSS-like languages', () => {
    for (const lang of [
      'css',
      'CSS',
      'less',
      'scss',
      'sass',
      'stylus',
    ]) {
      expect(
        detectColorUsage(
          `
      .foo {
        color: red;
        background: white;
        border-color: blue;
      }

      .bar {
        color: lightblue;
        background-color: darkgreen;
        border: 1px solid black;
      }
      `,
          lang,
        ).map(u => u.color),
      ).toEqual([
        'red',
        'white',
        'blue',
        'lightblue',
        'darkgreen',
        'black',
      ])
    }
  })

  it('does not detect named colors in non-CSS languages', () => {
    expect(
      detectColorUsage(
        `
      const color = 'red';
      const bg = 'blue';
      `,
        'javascript',
      ),
    ).toEqual([])
  })

  it('does not detect named colors in CSS variable names', () => {
    expect(
      detectColorUsage(
        `
      :root {
        --c-blue-1: #123456;
        --color-red-500: #ff0000;
        --bg-white: #ffffff;
      }
      `,
        'css',
      ).map(u => u.color),
    ).toEqual(['#123456', '#ff0000', '#ffffff'])
  })

  it('has no duplicate entries in NAMED_COLORS', () => {
    const names = NAMED_COLORS.split('|')
    expect(new Set(names).size).toBe(names.length)
  })
})

describe('defaultGetForegroundColor', () => {
  it('returns dark text for light backgrounds and light text for dark backgrounds', () => {
    expect(defaultGetForegroundColor('#ffffff')).toBe('#000000')
    expect(defaultGetForegroundColor('#fff9db')).toBe('#000000')
    expect(defaultGetForegroundColor('#000000')).toBe('#ffffff')
    expect(defaultGetForegroundColor('#145953')).toBe('#ffffff')
  })

  it('handles mid-luminance colors based on saturation', () => {
    expect(defaultGetForegroundColor('#808080')).toBe('#000000')
    expect(defaultGetForegroundColor('#555555')).toBe('#ffffff')
    expect(defaultGetForegroundColor('#ff0000')).toBe('#ffffff')
  })

  it('returns inherit for low-alpha colors', () => {
    expect(defaultGetForegroundColor('rgba(0, 0, 255, 0)')).toBe('inherit')
    expect(defaultGetForegroundColor('rgba(0, 0, 255, 0.3)')).toBe('inherit')
    expect(defaultGetForegroundColor('transparent')).toBe('inherit')
    expect(defaultGetForegroundColor('rgba(0, 0, 255, 0.5)')).toBe('#ffffff')
  })

  it('returns null for unparseable colors', () => {
    expect(defaultGetForegroundColor('rgb(1)')).toBeNull()
    expect(defaultGetForegroundColor('not-a-color')).toBeNull()
  })
})

describe('transformerColorHighlight', () => {
  it('has the expected transformer name', () => {
    expect(transformerColorHighlight().name).toBe('@shikijs/transformers:color-highlight')
  })

  it('highlights hex, functional, and named colors while skipping invalid ones', async () => {
    const code = `:root {
  --c-light: #fff9db;
  --c-dark: #145953;
  --c-rgb: rgb(204, 204, 255);
  --c-rgba-low: rgba(0, 0, 255, 0);
  --c-hsl: hsl(210, 80%, 100%);
  --c-hwb: hwb(240 0% 0%);
  --c-lab: lab(29.2345% 39.3825 20.0664);
  --c-lch: lch(29.2345% 44.2 27);
  --c-oklab: oklab(40.1% 0.1143 0.045);
  --c-oklch: oklch(40.1% 0.123 21.57);
  --c-named: red;
  --invalid-1: rgb(1);
  --invalid-2: #14554;
}`

    const html = await codeToHtml(code, {
      lang: 'css',
      theme: 'vitesse-dark',
      transformers: [
        transformerColorHighlight(),
      ],
    })

    expect(html).toContain('background-color:#fff9db;color:#000000;display:inline-block;padding:0 0.15em;margin:0 -0.15em;border-radius:0.2em">#fff9db</span>')
    expect(html).toContain('background-color:#145953;color:#ffffff;display:inline-block;padding:0 0.15em;margin:0 -0.15em;border-radius:0.2em">#145953</span>')
    expect(html).toContain('background-color:rgb(204, 204, 255);color:#000000;')
    expect(html).toContain('background-color:rgba(0, 0, 255, 0);color:inherit;')
    expect(html).toContain('background-color:hsl(210, 80%, 100%);color:#000000;')
    expect(html).toContain('background-color:hwb(240 0% 0%);color:#ffffff;')
    expect(html).toContain('background-color:lab(29.2345% 39.3825 20.0664);color:#ffffff;')
    expect(html).toContain('background-color:lch(29.2345% 44.2 27);color:#ffffff;')
    expect(html).toContain('background-color:oklab(40.1% 0.1143 0.045);color:#ffffff;')
    expect(html).toContain('background-color:oklch(40.1% 0.123 21.57);color:#ffffff;')
    expect(html).toContain('background-color:red;color:#ffffff;')
    expect(html).not.toContain('background-color:rgb(1)')
    expect(html).not.toContain('background-color:#14554')
  })

  it('highlights colors at column 0 and at the end of a line', async () => {
    const code = [
      '#ff0000',
      '#00ff00 is green',
      'color: #0000ff',
      'color: red',
      '#111111#eeeeee',
    ].join('\n')

    const html = await codeToHtml(code, {
      lang: 'css',
      theme: 'vitesse-dark',
      transformers: [
        transformerColorHighlight(),
      ],
    })

    expect(html).toContain('background-color:#ff0000;color:#ffffff;')
    expect(html).toContain('>#ff0000</span>')
    expect(html).toContain('background-color:#00ff00;color:#ffffff;')
    expect(html).toContain('>#00ff00</span>')
    expect(html).toContain('background-color:#0000ff;color:#ffffff;')
    expect(html).toContain('>#0000ff</span>')
    expect(html).toContain('background-color:red;color:#ffffff;')
    expect(html).toContain('>red</span>')
    expect(html).toContain('background-color:#111111;color:#ffffff;')
    expect(html).toContain('>#111111</span>')
    expect(html).toContain('background-color:#eeeeee;color:#000000;')
    expect(html).toContain('>#eeeeee</span>')
  })

  it('supports custom getForegroundColor including skipping with null', async () => {
    const html = await codeToHtml('color: #ff0000; background: #00ff00;', {
      lang: 'css',
      theme: 'vitesse-dark',
      transformers: [
        transformerColorHighlight({
          getForegroundColor: color => color === '#ff0000'
            ? '#123456'
            : null,
        }),
      ],
    })

    expect(html).toContain('background-color:#ff0000;color:#123456;')
    expect(html).not.toContain('background-color:#00ff00')
  })

  it('supports custom htmlStyle', async () => {
    const html = await codeToHtml('color: #ff0000;', {
      lang: 'css',
      theme: 'vitesse-dark',
      transformers: [
        transformerColorHighlight({
          htmlStyle: {
            'border-radius': '4px',
            'padding': '0 4px',
          },
        }),
      ],
    })

    expect(html).toContain('background-color:#ff0000;color:#ffffff;border-radius:4px;padding:0 4px">#ff0000</span>')
  })
})
