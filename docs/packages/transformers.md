---
outline: deep
---

# @shikijs/transformers

<Badges name="@shikijs/transformers" />

Common transformers for Shiki, inspired by [shiki-processor](https://github.com/innocenzi/shiki-processor).

## Install

::: code-group

```sh [npm]
npm i -D @shikijs/transformers
```

```sh [yarn]
yarn add -D @shikijs/transformers
```

```sh [pnpm]
pnpm add -D @shikijs/transformers
```

```sh [bun]
bun add -D @shikijs/transformers
```

```sh [deno]
deno add npm:@shikijs/transformers
```

:::

## Usage

```ts twoslash
// @twoslash-cache: {"v":1,"hash":"8efec5d385627b3d23e03e4c9bdf13f9a3c80178f3105cfb878cd54cef1eacb9","data":"N4Igdg9gJgpgziAXAbVAFwJ4AcZJACwgDcYAnEAGhDRgA808AKAQwBsBLZuASgAIAzAK5gAxmnYQwvNKWZg4/CKQC2ZAHIQ0zcZIAi7fv0YQsO+QH5EvACqz5iles3aJYfYYDyp1zysBlfHYAa3ZbOQUlVVIAHTB2ZSwlNGk7CMdSDS0zd35KECgIEQREEABVOBheAANkAEIRaEqAaiaAXSreOShquobYXgBaAfbpCF5lZlIgzqhYbq7eUhhlYhhujjB4ADo8uC1SBkQAZgAWKlYYMABzNHwkACYjqn2rmEPqVIcozJc9A1zzuxNg8qCJ8JNmGIyA8AL4UdDYXAlQgkcjPOjvFgcLh8BryZJ9GDWCAACTQylYVkYhKse1IQKuFF4JjMcCsAGFGsSSVw0F5WQAeABCwigFygABk5FdBMxXkyRWAxWtrPhljAAHx8AC8Gt4AAVSBBlOwKgK6QyNbF4okDrxCdzyaxdvtDgBGN0ABnOlxud0QXuek1e7wdpKdeQ2SIAbKDwbIoeREPc4QicHgUdD0fQ8Hi9vbGlZoiA8xALltWBArowAORq1iVmvcYsuybuk5nEAXa63JCdl5vXONSNApEATjjEMTSGjqeoiIzqzR1AxQ/xvHwTtpMgZrYOSDdAA5vV3fb3EP3g4PkRHAcCAyewVOaEnZ/D5+nkUu8jQcyUsZwPAFrAjoUtSha8Ba1xMiyPgclypK8vyPjCqK4pStcsryrwirKlAqrqlqViGsapowOaO7XFacQJEkwFEuGFJ7u6Y5PKePb+oG1BXqGCFkkxd5IlxT4Ji+B5jnOmCfgQ37Zrx640rwxaluWlbVnWMANhATYtlQextg8nqdt2fp9kGpAhkOsAjvewnxpCYnHJ6kkLl+qI/qu/5YEaOAHBgfCsNKRbUHAukgPp+7Jm6xlnv6l4WdeXbSjZQlupOonQsmLnSZmy6/pi3kmGQmB8JysDIZIcB+AyFwEaoqFKuKdWalstzqlYzUAEowFcpoyL8YAAIJgBgvAAD68H4lFXBK7AvmwpRxJIDV4c1TJQVcGrMQ89yHj6HFIAArOZlklG1qgpQe9zpQ5mUpu+UlIjJ7lyUwhW+SVNifJEZAVfIrXfekcCWJNgQhGE9g/aQyCtONvCijA/CjlAeQFEUeAQ2kURwAISjSGqoPBOwvBYOwOBRjsemug8JzHexpkBtd3EJe8/WQ0Dl0BmxIm3Um91pk9uUeX+IAATiKThF8ThZK4OTGN4lUg5jUsZM42T/H9viE+DgNRNatF2mzWPSwNOSo4UxRlBUPT1I0vAtCMCw1Lb/RDCMaBjBMUwzHMnRKosyyrOso5wJT4XU8m0Z0yZ56PCdiVGyrPzq4YnPRTd04XjCrSgsOJQAPT57wvR24EVz4Bw5doIgh2tPrtrJMAsS8BL7PfGrsv/BQze8IXvBbAPsQwgIRrKLwNYAAJwGD7AAFZwPnidQ3ANb13RTdSPRoGsN3YDD/wo/j9PROr2AsR5gSdvatUKkwBWVa1vWjbcFU5+Vckm4Urw1/MAA7swc0t6MVYOBWATIN4t0CtcKwNY0Ar13i3c6MAYGQFIFAGsCDW7G1IGyYuPdEG6xNinIw3AmR9xLv0MuFd2BVzrpvFufcB5bB7jnIe3A8iqC0EgUAGJLhwFcHgOBIAYQwiAA==="}
// [!code highlight:5]
import {
  transformerNotationDiff,
  // ...
} from '@shikijs/transformers'
import {
  codeToHtml,
} from 'shiki'

const code = `console.log('hello')`
const html = await codeToHtml(code, {
  lang: 'ts',
  theme: 'nord',
  transformers: [
    transformerNotationDiff(), // [!code highlight]
    // ...
  ],
})
```

## Unstyled

By default, transformers only apply classes and do not inject runtime styles; you can provide your own CSS rules or import optional opt-in stylesheets where provided (such as `@shikijs/transformers/style-fold.css`). Built-in transformers stay headless, zero-JS, and inside `<pre><code>`. For custom patterns (such as language classes, code block titles, custom highlight variants, or UI widgets), see [Transformer Recipes](/guide/transformers#recipes) and [Built-in vs. Userland Transformers](/guide/transformers#built-in-vs-userland-transformers).

## Matching Algorithm

Since v1.29.0, most notation transformers accept a `matchAlgorithm` option (`'v1' | 'v3'`) to control how comment notations count lines. Since Shiki v3.0, `'v3'` is the default; you can pass `matchAlgorithm: 'v1'` if you need the legacy v1 behavior.

```ts
const html = await codeToHtml(code, {
  lang: 'ts',
  theme: 'nord',
  transformers: [
    transformerNotationDiff({
      matchAlgorithm: 'v3', // [!code hl]
    }),
  ],
})
```

### `matchAlgorithm: 'v1'`

The matching algorithm mostly affects single-line comment matching. In `v1`, it counts the comment line itself as the first line:

```ts
// [\!code highlight:3]
console.log('highlighted') // [!code hl]
console.log('highlighted') // [!code hl]
console.log('not highlighted')
```

### `matchAlgorithm: 'v3'`

In `v3`, the matching algorithm will start counting from the line below the comment:

```ts
// [\!code highlight:2]
console.log('highlighted') // [!code hl]
console.log('highlighted') // [!code hl]
console.log('not highlighted')
```

### `removeEmptyLines`

By default (`removeEmptyLines: true`), a comment-only line containing a notation is removed once the notation is stripped. Set `removeEmptyLines: false` on any notation transformer to keep those lines as empty `<span class="line">` elements and apply the notation to the empty line itself (for example, to mark an added blank line in a diff). When `removeEmptyLines` is `false`, the kept empty line also counts as the first line of multi-line ranges such as `// [!code highlight:2]`:

```ts
const html = await codeToHtml(code, {
  lang: 'ts',
  theme: 'nord',
  transformers: [
    transformerNotationDiff({
      removeEmptyLines: false,
    }),
  ],
})
```

## Plain Text

Notation transformers also work in plain text and untokenized blocks (`text`, `plaintext`, `txt`, `plain`, `ansi`, or `theme: 'none'`). Notations must appear at the end of the line and may be preceded by a line comment prefix (`//`, `#`, `;`, `;;`, `%`, `%%`, or `--`), wrapped in a trailing block comment (`/* ... */` or `<!-- ... -->`), or written without any comment prefix:

````md
```txt
foo // [!code --]
bar [!code ++]
```
````

Literal notations that are not at the end of the line are left untouched. To display a literal notation at the end of a line, use [`transformerRemoveNotationEscape`](#transformerremovenotationescape).

Because plain text has no comment grammar, editor region comments (`#region` / `#endregion`) and trailing fold labels are only matched in tokenized languages.

## Transformers

### `transformerNotationDiff`

Use `[!code ++]` and `[!code --]` to mark added and removed lines.

````md
```ts
console.log('hewwo') // [\!code --]
console.log('hello') // [\!code ++]
console.log('goodbye')
```
````

Renders (with custom CSS rules):

```ts
console.log('hewwo') // [!code --]
console.log('hello') // [!code ++]
console.log('goodbye')
```

- `// [!code ++]` outputs: `<span class="line diff add">`
- `// [!code --]` outputs: `<span class="line diff remove">`
- The outer `<pre>` tag is modified: `<pre class="has-diff">`

Multi-line diffs also support `:N` line counts and `:start` / `:end` range blocks (for example `// [!code ++:start]` ... `// [!code ++:end]` or `// [!code --:start]` ... `// [!code --:end]`).

::: details HTML Output

```html
<!-- Output (stripped of `style` attributes for clarity) -->
<pre class="shiki has-diff"> <!-- Notice `has-diff` -->
  <code>
    <span class="line"></span>
    <span class="line"><span>function</span><span>()</span><span></span><span>{</span></span>
    <span class="line diff remove">  <!-- Notice `diff` and `remove` -->
      <span></span><span>console</span><span>.</span><span>log</span><span>(</span><span>&#39;</span><span>hewwo</span><span>&#39;</span><span>) </span>
    </span>
    <span class="line diff add">  <!-- Notice `diff` and `add` -->
      <span></span><span>console</span><span>.</span><span>log</span><span>(</span><span>&#39;</span><span>hello</span><span>&#39;</span><span>) </span>
    </span>
    <span class="line"><span></span><span>}</span></span>
    <span class="line"><span></span></span>
  </code>
</pre>
```

:::

---

### `transformerNotationHighlight`

Use `[!code highlight]` to highlight a line.

````md
```ts
console.log('Not highlighted')
console.log('Highlighted') // [\!code highlight]
console.log('Not highlighted')
```
````

Renders (with custom CSS rules):

```ts
console.log('Not highlighted')
console.log('Highlighted') // [!code highlight]
console.log('Not highlighted')
```

- `// [!code highlight]` outputs: `<span class="line highlighted">`
- The outer `<pre>` tag is modified: `<pre class="has-highlighted">`

You can also highlight multiple lines with a single comment:

````md
```ts
// [\!code highlight:3]
console.log('Highlighted')
console.log('Highlighted')
console.log('Highlighted')
console.log('Not highlighted')
```

```ts
console.log('Not highlighted')
// [\!code highlight:1]
console.log('Highlighted')
console.log('Not highlighted')
```
````

Renders:

```ts
// [!code highlight:3]
console.log('Highlighted')
console.log('Highlighted')
console.log('Highlighted')
console.log('Not highlighted')
```

```ts
console.log('Not highlighted')
// [!code highlight:1]
console.log('Highlighted')
console.log('Not highlighted')
```

Or wrap a block with `:start` and `:end` (supported by all line-notation transformers: `transformerNotationHighlight`, `transformerNotationDiff`, `transformerNotationFocus`, `transformerNotationErrorLevel`, and `transformerNotationMap`):

````md
```ts
// [\!code highlight:start]
console.log('Highlighted')
console.log('Highlighted')
// [\!code highlight:end]
console.log('Not highlighted')
```
````

Renders:

```ts demo:notation-highlight
// [!code highlight:start]
console.log('Highlighted')
console.log('Highlighted')
// [!code highlight:end]
console.log('Not highlighted')
```

`:start` and `:end` work as standalone comments or inline trailing comments (inclusive), support nested and interleaved blocks, apply an unclosed `:start` through the end of the code block, and strip stray `:end` comments without adding classes.

---

### `transformerNotationWordHighlight`

Use `[!code word:Hello]` to highlight the word `Hello` in any subsequent code.

````md
```ts
// [\!code word:Hello]
const message = 'Hello World'
console.log(message) // prints Hello World
```
````

Renders (with custom CSS rules):

```ts
// [!code word:Hello]
const message = 'Hello World'
console.log(message) // prints Hello World
```

Outputs: `<span class="highlighted-word">Hello</span>` for matched words.

You can also specify the number of lines to highlight words on, e.g. `[!code word:Hello:1]` will only highlight occurrences of `Hello` on the next line.

````md
```ts
// [\!code word:Hello:1]
const message = 'Hello World'
console.log(message) // prints Hello World
```
````

Renders:

```ts
// [!code word:Hello:1]
const message = 'Hello World'
console.log(message) // prints Hello World
```

---

### `transformerNotationFocus`

Use `[!code focus]` to focus a line.

````md
```ts
console.log('Not focused');
console.log('Focused') // [\!code focus]
console.log('Not focused');
```
````

Renders (with custom CSS rules):

```ts
console.log('Not focused')
console.log('Focused') // [!code focus]
console.log('Not focused')
```

- Outputs: `<span class="line focused">`
- The outer `<pre>` tag is modified: `<pre class="has-focused">`

You can also focus multiple lines with a single comment:

````md
```ts
// [\!code focus:3]
console.log('Focused')
console.log('Focused')
console.log('Focused')
console.log('Not focused')
```
````

Renders:

```ts
// [!code focus:3]
console.log('Focused')
console.log('Focused')
console.log('Focused')
console.log('Not focused')
```

---

### `transformerNotationErrorLevel`

Use `[!code error]`, `[!code warning]`, and `[!code info]` to mark a line with an error, warning, or info levels.

````md
```ts
console.log('No errors or warnings')
console.error('Error') // [\!code error]
console.warn('Warning') // [\!code warning]
console.log('Info') // [\!code info]
```
````

- Outputs: `<span class="line highlighted error">` for errors
- Outputs: `<span class="line highlighted warning">` for warnings
- Outputs: `<span class="line highlighted info">` for info
- The outer `<pre>` tag is modified: `<pre class="has-highlighted">`

With some additional CSS rules, you can make it look like this:

```ts
console.log('No errors or warnings')
console.error('Error') // [!code error]
console.warn('Warning') // [!code warning]
console.log('Info') // [!code info]
```

---

### `transformerNotationFold`

Use `[!code fold:start]` / `[!code fold:end]`, `[!code fold:N]`, or editor region comments (`#region` / `#endregion`) to wrap foldable code regions in native `<details>` / `<summary>` elements without client-side JavaScript. Arbitrary nesting and optional fold labels are supported.

````md
```ts
// [\!code fold:start] Variables
const a = 1

// [\!code fold:start] Nested
const b = 2
// [\!code fold:end]
// [\!code fold:end]

console.log(a, b)
```
````

Renders (with custom CSS rules):

```ts
// [!code fold:start] Variables
const a = 1

// [!code fold:start] Nested
const b = 2
// [!code fold:end]
// [!code fold:end]

console.log(a, b)
```

You can also use line counts (`// [!code fold:3] Label`) or editor region comments (`// #region Label` ... `// #endregion`, enabled by default via `matchRegion: true`):

````md
```ts
// #region Helpers
function add(a: number, b: number) {
  return a + b
}
// #endregion
```
````

Renders:

```ts demo:fold-region
// #region Helpers
function add(a: number, b: number) {
  return a + b
}
// #endregion
```

- Outputs: `<details class="fold" open><summary class="fold-summary">Label</summary>...</details>`
- The outer `<pre>` tag is modified: `<pre class="has-fold">`
- Only applies in `'classic'` structure (`structure: 'inline'` is left untouched)

Options:

- `defaultOpen`: whether folded regions render expanded (`<details open>`). Default `true`.
- `matchRegion`: also match `#region` / `#endregion` comments. Default `true`.
- `classFold`: class for `<details>`. Default `'fold'`.
- `classFoldSummary`: class for `<summary>`. Default `'fold-summary'`.
- `classActivePre`: class added to `<pre>` when folds are present. Default `'has-fold'`.
- `classActiveCode`: class added to `<code>` when folds are present.
- `matchAlgorithm`: `'v1' | 'v3'`. Default `'v3'`.
- `removeEmptyLines`: whether standalone notation comment lines are removed. Default `true`.

An optional VS Code / Monaco-inspired stylesheet is included and can be imported directly:

```ts
import '@shikijs/transformers/style-fold.css'
```

It exposes CSS custom properties for theming: `--shiki-fold-gutter`, `--shiki-fold-bg`, `--shiki-fold-icon-color`, `--shiki-fold-icon-opacity`, `--shiki-fold-icon-opacity-collapsed`, `--shiki-fold-icon-opacity-hover`, and `--shiki-fold-ellipsis-opacity`.

::: details HTML Output

```html
<!-- Output (stripped of `style` attributes for clarity) -->
<pre class="shiki has-fold">
  <code>
    <details class="fold" open>
      <summary class="fold-summary">Variables</summary>
      <span class="line"><span>const a = 1</span></span>
      <details class="fold" open>
        <summary class="fold-summary">Nested</summary>
        <span class="line"><span>const b = 2</span></span>
      </details>
    </details>
    <span class="line"><span>console.log(a, b)</span></span>
  </code>
</pre>
```

:::

---

### `transformerRenderWhitespace`

Render whitespaces (tabs and spaces) as individual spans, with classes `tab` and `space`.

Options:

- `position`: `'all' | 'boundary' | 'trailing' | 'leading'`. Default `'all'`.

With some additional CSS rules, you can make it look like this:

```js demo:whitespace
function block() {
  space()
  tab()
}
```

::: details Example CSS

```css
pre.shiki .tab,
pre.shiki .space {
  position: relative;
}

pre.shiki .tab::before {
  content: '⇥';
  position: absolute;
  opacity: 0.3;
}

pre.shiki .space::before {
  content: '·';
  position: absolute;
  opacity: 0.3;
}
```

:::

---

### `transformerRenderIndentGuides`

Render indentations as individual spans, with class `indent`.

With some additional CSS rules, you can make it look like this:

```js demo:indent-guides
function func() {
  console.log(1)

  for (const i of []) {
    console.log(2)
  }
}
```

::: details Example CSS

```css
pre.shiki .indent {
  display: inline-block;
  position: relative;
  left: var(--indent-offset);
}

pre.shiki .indent:empty {
  height: 1lh;
  vertical-align: bottom;
}

pre.shiki .indent::before {
  content: '';
  position: absolute;
  opacity: 0.15;
  width: 1px;
  height: 100%;
  background-color: currentColor;
}
```

:::

---

### `transformerRenderLineNumber`

Render line numbers as individual spans, with class `line-number`.

```ts
import { transformerRenderLineNumber } from '@shikijs/transformers'

const html = await codeToHtml(code, {
  transformers: [
    transformerRenderLineNumber(),
  ],
})
```

Options:

- `start`: Start number. Default `1`.
- `classLineNumber`: Class for line number. Default `'line-number'`.

With some additional CSS rules, you can make it look like this:

```ts demo:line-number
function greet(name: string) {
  const message = `Hello, ${name}!`
  console.log(message)
  return message
}
```

::: details Example CSS

```css
pre.shiki .line-number {
  user-select: none;
  opacity: 0.5;
  margin-right: 1em;
}
```

:::

For a zero-DOM alternative using CSS counters, see [Pure-CSS Line Numbers](/guide/transformers#pure-css-line-numbers).

---

### `transformerMetaHighlight`

Highlight lines based on the [meta string](/guide/transformers#meta) provided on the code snippet.

````md
```js {1,3-4}
console.log('1')
console.log('2')
console.log('3')
console.log('4')
```
````

Renders (with custom CSS rules):

```js {1,3-4}
console.log('1')
console.log('2')
console.log('3')
console.log('4')
```

- Outputs: `<span class="line highlighted">` for included lines.

Options:

- `className`: Class for highlighted lines. Default `'highlighted'`.
- `zeroIndexed`: Interpret line numbers as 0-indexed. Default `false`.
- `classActivePre`: Class added to `<pre>` when highlighted lines are matched. Default `undefined`.
- `classActiveCode`: Class added to `<code>` when highlighted lines are matched. Default `undefined`.

---

### `transformerMetaMap`

Parse `key={1,3-5}` line ranges from the [meta string](/guide/transformers#meta) and apply mapped classes to matching lines. Useful for custom annotations or languages without comment syntax (e.g. `json`, `txt`).

```ts
import { transformerMetaMap } from '@shikijs/transformers'

const html = await codeToHtml(code, {
  lang: 'json',
  theme: 'nord',
  meta: { __raw: 'note={1,3-4}' },
  transformers: [
    transformerMetaMap({
      classMap: {
        note: ['highlighted', 'note'],
      },
      classActivePre: 'has-notes',
    }),
  ],
})
```

````md
```json note={1,3-4}
{
  "name": "shiki",
  "version": "4.0.0",
  "license": "MIT"
}
```
````

Renders (with custom CSS rules):

```json note={1,3-4} demo:meta-map
{
  "name": "shiki",
  "version": "4.0.0",
  "license": "MIT"
}
```

Options:

- `classMap`: Map of meta keys to CSS class name(s) (`Record<string, string | string[]>`).
- `classActivePre`: Class added to `<pre>` when at least one line is matched.
- `classActiveCode`: Class added to `<code>` when at least one line is matched.
- `zeroIndexed`: Interpret line numbers as 0-indexed. Default `false`.

---

### `transformerMetaDiff`

Use `add={1,3-5}` and `remove={2}` in the [meta string](/guide/transformers#meta) to mark added and removed lines.

````md
```ts add={2} remove={1}
console.log('hewwo')
console.log('hello')
console.log('goodbye')
```
````

Renders (with custom CSS rules):

```ts add={2} remove={1} demo:meta-diff
console.log('hewwo')
console.log('hello')
console.log('goodbye')
```

- Outputs: `<span class="line diff add">` for added lines.
- Outputs: `<span class="line diff remove">` for removed lines.
- The outer `<pre>` tag is modified: `<pre class="has-diff">`.

Options: `classLineAdd`, `classLineRemove`, `classActivePre`, `classActiveCode`, `zeroIndexed`.

---

### `transformerMetaFocus`

Use `focus={2}` in the [meta string](/guide/transformers#meta) to mark focused lines.

````md
```ts focus={2}
console.log('Not focused')
console.log('Focused')
console.log('Not focused')
```
````

Renders (with custom CSS rules):

```ts focus={2} demo:meta-focus
console.log('Not focused')
console.log('Focused')
console.log('Not focused')
```

- Outputs: `<span class="line focused">` for focused lines.
- The outer `<pre>` tag is modified: `<pre class="has-focused">`.

Options: `classActiveLine`, `classActivePre`, `classActiveCode`, `zeroIndexed`.

---

### `transformerMetaErrorLevel`

Use `error={2-3}`, `warning={4}`, and `info={5}` in the [meta string](/guide/transformers#meta) to mark lines with error, warning, or info levels.

````md
```ts error={2-3} warning={4} info={5}
console.log('No errors or warnings')
console.error('Error')
console.error('Error')
console.warn('Warning')
console.info('Info')
```
````

Renders (with custom CSS rules):

```ts error={2-3} warning={4} info={5} demo:meta-error-level
console.log('No errors or warnings')
console.error('Error')
console.error('Error')
console.warn('Warning')
console.info('Info')
```

- Outputs: `<span class="line highlighted error">` for errors.
- Outputs: `<span class="line highlighted warning">` for warnings.
- Outputs: `<span class="line highlighted info">` for info.
- The outer `<pre>` tag is modified: `<pre class="has-highlighted">`.

Options: `classMap`, `classActivePre`, `classActiveCode`, `zeroIndexed`.

---

### `transformerMetaWordHighlight`

Highlight words based on the meta string provided on the code snippet.

````md
```js /Hello/
const msg = 'Hello World'
console.log(msg)
console.log(msg) // prints Hello World
```
````

Renders (with custom CSS rules):

```js /Hello/
const msg = 'Hello World'
console.log(msg)
console.log(msg) // prints Hello World
```

Outputs: `<span class="highlighted-word">Hello</span>` for matched words.

---

### `transformerCompactLineOptions`

Support for `shiki`'s legacy `lineOptions` API that was removed in Shiki v1.

```ts
import { transformerCompactLineOptions } from '@shikijs/transformers'

const html = await codeToHtml(code, {
  lang: 'ts',
  theme: 'nord',
  transformers: [
    transformerCompactLineOptions([
      {
        line: 2,
        classes: ['highlighted'],
      },
    ]),
  ],
})
```

Renders (with `{ line: 2, classes: ['highlighted'] }`):

```ts demo:compact-line-options
console.log('Line 1')
console.log('Line 2 (highlighted via lineOptions)')
console.log('Line 3')
```

---

### `transformerRemoveLineBreak`

Remove newline (`\n`) text nodes between `<span class="line">` elements. Useful when you style `.line` with `display: block` or CSS Grid so the browser does not render extra blank lines between blocks.

```ts
import { transformerRemoveLineBreak } from '@shikijs/transformers'

const html = await codeToHtml(code, {
  lang: 'ts',
  theme: 'nord',
  transformers: [
    transformerRemoveLineBreak(),
  ],
})
```

Before (default HTML output includes `\n` between lines):

```html
<pre class="shiki"><code><span class="line"><span>const a = 1</span></span>
<span class="line"><span>const b = 2</span></span></code></pre>
```

After (with `transformerRemoveLineBreak()`):

```html
<pre class="shiki"><code><span class="line"><span>const a = 1</span></span><span class="line"><span>const b = 2</span></span></code></pre>
```

---

### `transformerRemoveNotationEscape`

Transform escaped notations like `// [\!code ...]` to literal `// [!code ...]`, so you can display notation syntax in documentation without triggering other notation transformers or leaving the backslash visible.

````md demo:raw-escape
```ts
console.log('Not highlighted') // [\!code highlight]
```
````

Renders (without triggering line highlight and with the backslash removed):

```ts
console.log('Not highlighted') // [\!code highlight]
```

---

### `transformerStyleToClass`

Convert Shiki's inline styles to unique classes.

Class names are generated based on the hash value of the style object with the prefix/suffix you provide. You can put this transformer in multiple highlights passes and then get the CSS at the end to reuse the exact same styles. As Shiki doesn't handle CSS, it's on your integration to decide how to extract and apply/bundle the CSS.

For example:

```ts
import { transformerStyleToClass } from '@shikijs/transformers'
import { codeToHtml } from 'shiki'

const toClass = transformerStyleToClass({ // [!code highlight:3]
  classPrefix: '__shiki_',
})

const code = `console.log('hello')`
const html = await codeToHtml(code, {
  lang: 'ts',
  themes: {
    dark: 'vitesse-dark',
    light: 'vitesse-light',
  },
  defaultColor: false,
  transformers: [toClass], // [!code highlight]
})

// The transformer instance exposes some methods to get the CSS
const css = toClass.getCSS() // [!code highlight]

// use `html` and `css` in your app
```

Before (default inline `style` attributes):

```html
<pre class="shiki shiki-themes vitesse-dark vitesse-light" style="--shiki-dark:#dbd7caee;--shiki-light:#393a34;--shiki-dark-bg:#121212;--shiki-light-bg:#ffffff;" tabindex="0"><code><span class="line">
  <span style="--shiki-dark:#BD976A;--shiki-light:#B07D48;">console</span>
  <span style="--shiki-dark:#666666;--shiki-light:#999999;">.</span>
  <span style="--shiki-dark:#80A665;--shiki-light:#59873A;">log</span>
  <span style="--shiki-dark:#666666;--shiki-light:#999999;">(</span>
  <span style="--shiki-dark:#C98A7D77;--shiki-light:#B5695977;">'</span>
  <span style="--shiki-dark:#C98A7D;--shiki-light:#B56959;">hello</span>
  <span style="--shiki-dark:#C98A7D77;--shiki-light:#B5695977;">'</span>
  <span style="--shiki-dark:#666666;--shiki-light:#999999;">)</span>
</span></code></pre>
```

After (HTML output with generated class names):

```html
<pre class="shiki shiki-themes vitesse-dark vitesse-light __shiki_9knfln" tabindex="0"><code><span class="line">
  <span class="__shiki_14cn0u">console</span>
  <span class="__shiki_ps5uht">.</span>
  <span class="__shiki_1zrdwt">log</span>
  <span class="__shiki_ps5uht">(</span>
  <span class="__shiki_236mh3">'</span>
  <span class="__shiki_1g4r39">hello</span>
  <span class="__shiki_236mh3">'</span>
  <span class="__shiki_ps5uht">)</span>
</span></code></pre>
```

Generated CSS output (`toClass.getCSS()`):

```css
.__shiki_14cn0u {
  --shiki-dark: #bd976a;
  --shiki-light: #b07d48;
}
.__shiki_ps5uht {
  --shiki-dark: #666666;
  --shiki-light: #999999;
}
.__shiki_1zrdwt {
  --shiki-dark: #80a665;
  --shiki-light: #59873a;
}
.__shiki_236mh3 {
  --shiki-dark: #c98a7d77;
  --shiki-light: #b5695977;
}
.__shiki_1g4r39 {
  --shiki-dark: #c98a7d;
  --shiki-light: #b56959;
}
.__shiki_9knfln {
  --shiki-dark: #dbd7caee;
  --shiki-light: #393a34;
  --shiki-dark-bg: #121212;
  --shiki-light-bg: #ffffff;
}
```

---

### `transformerRemoveComments`

Remove comments from the code. It works by checking the internal grammar token metadata to determine if the token is a comment.

This transformer requires `includeExplanation: true` to work.

```ts
import { transformerRemoveComments } from '@shikijs/transformers'

const html = await codeToHtml(code, {
  lang: 'ts',
  includeExplanation: true, // [!code highlight]
  transformers: [
    transformerRemoveComments(), // [!code highlight]
  ],
})
```

Options:

- `removeEmptyLines`: Remove lines that become empty after removing comments. Default `true`.

For example:

````md
```js
// This is a comment
const x = 1 // Inline comment
/* Block comment */
const y = 2
// Another comment
console.log(x + y)
```
````

Renders:

```js demo:remove-comments
// This is a comment
const x = 1 // Inline comment
/* Block comment */
const y = 2
// Another comment
console.log(x + y)
```

---

### `transformerInlayIconify`

Render inline [Iconify](https://iconify.design) icon preview elements before matched icon names in code blocks, similar to [Iconify IntelliSense](https://github.com/antfu/vscode-iconify).

To avoid bundling the Iconify collections list unless needed, this transformer is exported from a dedicated subpath `@shikijs/transformers/inlay-iconify` instead of the root package entry.

```ts
import { transformerInlayIconify } from '@shikijs/transformers/inlay-iconify'
import { codeToHtml } from 'shiki'

const html = await codeToHtml(code, {
  lang: 'html',
  theme: 'vitesse-dark',
  transformers: [
    transformerInlayIconify(), // [!code highlight]
  ],
})
```

For matched icon names such as `i-carbon:car` or `i-ph:acorn-duotone`, it inserts `<span class="{matched-icon-name} shiki-inlay-iconify"></span>` before the token. Pair it with [UnoCSS Icons](https://unocss.dev/presets/icons) (or customize the generated attributes via `getElementProps`) to render the actual icons.

````md
```html
<button class="i-carbon:car"></button>
<div class="i-ph:acorn-duotone"></div>
<a class="i-carbon:logo-github"></a>
<span class="i-ph:rocket-launch-duotone"></span>
```
````

Renders (with UnoCSS Icons & custom CSS rules):

```html demo:inlay-iconify
<button class="i-carbon:car"></button>
<div class="i-ph:acorn-duotone"></div>
<a class="i-carbon:logo-github"></a>
<span class="i-ph:rocket-launch-duotone"></span>
```

Options:

- `class`: Additional class(es) added to the inlay element (`string | string[]`). Ignored when `getElementProps` is provided. Default `'shiki-inlay-iconify'`.
- `prefix`: Icon name prefixes to match (`readonly string[]`). With an empty prefix, only the `collection:icon` form is matched. Default `['i-', '']`.
- `elementTag`: Tag name for the inlay element. Default `'span'`.
- `collections`: Iconify collection prefixes to match (`readonly string[]`). Defaults to `defaultCollections`.
- `getElementProps`: Custom `(name: string, parsed: { collection: string, icon: string }) => Record<string, string> | undefined | null` callback to customize the inlay element attributes, or return `undefined` / `null` to skip an icon.

For example, to render the icons from the [Iconify API](https://iconify.design/docs/api/svg.html) without UnoCSS:

```ts
transformerInlayIconify({
  getElementProps: (name, { collection, icon }) => ({
    class: 'shiki-inlay-iconify',
    style: `background: url(https://api.iconify.design/${collection}/${icon}.svg) center / contain no-repeat`,
  }),
})
```

::: details Example CSS

```css
.shiki-inlay-iconify {
  display: inline-block;
  width: 1.2em;
  height: 1.2em;
  vertical-align: sub;
  margin-right: 0.25em;
}
```

:::

---

### `transformerColorHighlight`

Highlight color literals inline with matching background colors and contrast-adjusted foreground colors. Supports hex codes (`#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`), CSS color functions (`rgb()`, `rgba()`, `hsl()`, `hsla()`, `hwb()`, `lab()`, `lch()`, `oklab()`, `oklch()`), and CSS named colors in CSS-like languages (`css`, `less`, `scss`, `sass`, `stylus`).

Because this transformer depends on [`colorjs.io`](https://colorjs.io/) for color parsing and luminance calculation, it is exported from a dedicated subpath `@shikijs/transformers/color-highlight` with `colorjs.io` as an optional peer dependency.

Install `colorjs.io` alongside `@shikijs/transformers`:

::: code-group

```sh [npm]
npm i -D @shikijs/transformers colorjs.io
```

```sh [yarn]
yarn add -D @shikijs/transformers colorjs.io
```

```sh [pnpm]
pnpm add -D @shikijs/transformers colorjs.io
```

```sh [bun]
bun add -D @shikijs/transformers colorjs.io
```

```sh [deno]
deno add npm:@shikijs/transformers npm:colorjs.io
```

:::

```ts
import { transformerColorHighlight } from '@shikijs/transformers/color-highlight'
import { codeToHtml } from 'shiki'

const html = await codeToHtml(code, {
  lang: 'css',
  theme: 'vitesse-dark',
  transformers: [
    transformerColorHighlight(), // [!code highlight]
  ],
})
```

Renders:

```css demo:color-highlight
:root {
  --hex-blue: #3b82f6;
  --hex-amber: #f59e0b;
  --hex-alpha: #10b98140;
  --rgb-red: rgb(239 68 68);
  --hsl-purple: hsl(271 81% 56%);
  --oklch-green: oklch(0.72 0.19 149);
  --named-purple: rebeccapurple;
  --named-coral: coral;
  --named-sky: skyblue;
}
```

Options:

- `getForegroundColor`: Custom function `(color: string) => string | null` to determine the foreground color for a matched background color. Return `null` to skip highlighting a color. Defaults to `defaultGetForegroundColor`, which uses `colorjs.io` to pick `'#000000'`, `'#ffffff'`, or `'inherit'` (for colors with `alpha <= 0.3`).
- `htmlStyle`: Custom inline styles applied to highlighted color spans. Default `{ display: 'inline-block', padding: '0 0.15em', margin: '0 -0.15em', 'border-radius': '0.2em' }`.

For example, customizing styles or skipping specific colors:

```ts
import {
  defaultGetForegroundColor,
  transformerColorHighlight,
} from '@shikijs/transformers/color-highlight'

transformerColorHighlight({
  getForegroundColor(color) {
    if (color === 'transparent')
      return null
    return defaultGetForegroundColor(color)
  },
  htmlStyle: {
    'display': 'inline-block',
    'padding': '0 0.2em',
    'border-radius': '0.25em',
  },
})
```
