import { codeToHtml } from 'shiki'
import { expect, it } from 'vitest'
import { rendererRich, transformerTwoslash } from '../src'

const styleTag = `
<link rel="stylesheet" href="../../../style-rich.css" />
<style>
html, body { margin: 0; }
.shiki { padding: 2em; }

.dark .shiki,
.dark .shiki span {
  color: var(--shiki-dark, inherit);
  --twoslash-popup-bg: var(--shiki-dark-bg, inherit);
}

.dark .shiki {
  background-color: var(--shiki-dark-bg, inherit);
}

html:not(.dark) .shiki,
html:not(.dark) .shiki span {
  color: var(--shiki-light, inherit);
  --twoslash-popup-bg: var(--shiki-light-bg, inherit);
}

html:not(.dark) .shiki {
  background-color: var(--shiki-light-bg, inherit);
}
</style>
`

const colorToggle = `
<script>
function toggleColor() {
  const html = document.querySelector('html')
  html.classList.toggle('dark')
}
</script>
<div style="margin: 5em 2em">
<button onclick="toggleColor()">Toggle color</button>
</div>
`

it('rich', async () => {
  const code = `
// @errors: 2540
interface Todo {
  /** The title of the todo item */
  title: string;
}

const todo: Readonly<Todo> = {
  title: "Delete inactive users".toUpperCase(),
//  ^?
};

todo.title = "Hello";

Number.parseInt(todo.title, 10);
//      ^|
`.trim()

  const html = await codeToHtml(code, {
    lang: 'ts',
    themes: {
      dark: 'vitesse-dark',
      light: 'vitesse-light',
    },
    defaultColor: false,
    meta: {
      title: 'test',
    },
    transformers: [
      transformerTwoslash({
        renderer: rendererRich(),
      }),
    ],
  })

  await expect(styleTag + html + colorToggle).toMatchFileSnapshot('./out/rich/rich.html')

  const htmlNoTheme = await codeToHtml(code, {
    lang: 'ts',
    theme: 'none',
    transformers: [
      transformerTwoslash({
        renderer: rendererRich(),
      }),
    ],
  })

  await expect(styleTag + htmlNoTheme).toMatchFileSnapshot('./out/rich/rich-none-theme.html')
})

it('error rendering hover', async () => {
  const code = `
// @errors: 2540
interface Todo {
  title: string;
}

const todo: Readonly<Todo> = {
  title: "Delete inactive users".toUpperCase(),
};

todo.title = "Hello";
`.trim()

  const htmlErrorsHover = await codeToHtml(code, {
    lang: 'ts',
    theme: 'vitesse-light',
    transformers: [
      transformerTwoslash({
        renderer: rendererRich({
          errorRendering: 'hover',
        }),
      }),
    ],
  })

  await expect(styleTag + htmlErrorsHover).toMatchFileSnapshot('./out/rich/rich-error-hover.html')
})

it('no-icons', async () => {
  const code = `
const obj = {
  boo: 1,
  bar: () => 2,
  baz: 'string'
}
obj.boo
//   ^|
`.trim()

  const html = await codeToHtml(code, {
    lang: 'ts',
    theme: 'nord',
    defaultColor: false,
    transformers: [
      transformerTwoslash({
        renderer: rendererRich({
          completionIcons: false,
        }),
      }),
    ],
  })

  await expect(
    /* eslint-disable prefer-template */
    styleTag
    + html
    + '<style>:root {--twoslash-popup-bg: #2e3440;}</style>'
    + colorToggle,
  ).toMatchFileSnapshot('./out/rich/no-icons.html')
})

it('custom-tags', async () => {
  const code = `
import { createHighlighterCore } from 'shiki/core'
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript'

const shiki = await createHighlighterCore({
  engine: createJavaScriptRegexEngine(),
})

// @log: Custom log message
const a = 1
// @error: Custom error message
const b = 1
// @warn: Custom warning message
const c = 1
// @annotate: Custom annotation message
`.trim()

  const html = await codeToHtml(code, {
    lang: 'ts',
    themes: {
      light: 'min-light',
      dark: 'min-dark',
    },
    defaultColor: false,
    transformers: [
      transformerTwoslash({
        renderer: rendererRich(),
      }),
    ],
  })

  await expect(
    styleTag
    + html
    + colorToggle,
  ).toMatchFileSnapshot('./out/rich/custom-tags.html')
})

it('line-query', async () => {
  const code = `
// @errors: 2540
interface Todo {
  /** The title of the todo item */
  title: string;
}

const todo: Readonly<Todo> = {
  title: "Delete inactive users".toUpperCase(),
//  ^?
};

todo.title = "Hello";

Number.parseInt(todo.title, 10);
//      ^|
`.trim()

  const htmlWithSeparateLine = await codeToHtml(code, {
    lang: 'ts',
    themes: {
      dark: 'vitesse-dark',
      light: 'vitesse-light',
    },
    defaultColor: false,
    transformers: [
      transformerTwoslash({
        renderer: rendererRich({
          queryRendering: 'line',
        }),
      }),
    ],
  })

  await expect(styleTag + htmlWithSeparateLine + colorToggle)
    .toMatchFileSnapshot('./out/rich/line-query.html')
})

// https://github.com/shikijs/shiki/issues/990
// https://github.com/shikijs/shiki/pull/1174
it('works with decorations added by other transformers', async () => {
  const code = `
const foo = 1
const bar = 2
const baz = 3
const target = foo + bar + baz
//    ^?
`.trim()

  const html = await codeToHtml(code, {
    lang: 'ts',
    theme: 'vitesse-dark',
    transformers: [
      {
        name: 'test:meta-word-highlight',
        preprocess(code, options) {
          const index = code.indexOf('target')
          options.decorations ||= []
          options.decorations.push({
            start: index,
            end: index + 'target'.length,
            properties: { class: 'highlighted-word' },
          })
        },
      },
      transformerTwoslash({
        explicitTrigger: true,
        renderer: rendererRich(),
      }),
    ],
    meta: {
      __raw: '/target/ twoslash',
    },
  })

  expect(html).toContain('highlighted-word')
  expect(html).toContain('twoslash-popup-container')
  // Outer decorations must not leak into highlighted popup code
  const popupCode = html.match(/<code class="twoslash-popup-code">.*?<\/code>/s)?.[0]
  expect(popupCode).toBeTruthy()
  expect(popupCode).not.toContain('highlighted-word')
})

it('works with decorations after a twoslash hover token on the same line', async () => {
  const code = 'let a = 1; a'

  const html = await codeToHtml(code, {
    lang: 'ts',
    theme: 'vitesse-dark',
    decorations: [
      {
        start: { line: 0, character: 11 },
        end: { line: 0, character: 12 },
        properties: { class: 'highlighted-word' },
      },
    ],
    transformers: [
      transformerTwoslash({
        renderer: rendererRich(),
      }),
    ],
  })

  expect(html).toContain('highlighted-word')
  expect(html).toContain('twoslash-popup-container')
})
