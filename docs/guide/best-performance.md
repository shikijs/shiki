---
outline: deep
---

# Best Performance Practices

This guide will help you to improve the performance of your Shiki usage.

## Cache the Highlighter Instance

The highlighter instance is expensive to create. Most of the time, you should create the highlighter instance once and reuse it for multiple highlight operations (singleton pattern).

For example:

```ts
import { createHighlighterCore } from 'shiki/core'

const highlighterPromise = createHighlighterCore({ /* ... */ })

export async function highlightCode(code: string, lang: string) {
  const highlighter = await highlighterPromise
  return highlighter.codeToHtml(code, lang)
}
```

When you no longer need a highlighter instance, you can call the `dispose()` method to release the resources. (It can't be GC-ed automatically, you need to do it explicitly.)

```ts
highlighter.dispose()
```

## Fine-Grained Bundle

The pre-built bundles are for easy usage, and mostly intended for a Node.js environment where you aren't worried about the bundle size. If you are building a web application or in a resource-constrained environment, it's always better to use the fine-grained bundles to reduce the bundle size and memory usage.

**Avoid importing `shiki`, `shiki/bundle/full`, `shiki/bundle/web` directly**.

Instead, import fine-grained modules like `shiki/core`, `shiki/engine/javascript`, `@shikijs/langs/typescript`, `@shikijs/themes/dark-plus`, etc.

```ts
import { createHighlighterCore } from 'shiki/core'
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript'

const highlighter = await createHighlighterCore({
  themes: [
    import('@shikijs/themes/nord'),
    import('@shikijs/themes/dark-plus'),
    // ...
  ],
  langs: [
    import('@shikijs/langs/typescript'),
    import('@shikijs/langs/javascript'),
    // ...
  ],
  engine: createJavaScriptRegexEngine()
})
```

To compose the fine-grained bundles easily, we also provide the [`shiki-codegen`](/packages/codegen) tool to generate fine-grained bundles for you.

Learn more about [Fine-Grained Bundles](/guide/bundles#fine-grained-bundle).

::: tip
When using languages with embedded content (like `markdown`, `vue`, `mdx`), remember that embedded languages are **not loaded automatically** in fine-grained bundles. See [Handling Embedded Languages](/guide/bundles#handling-embedded-languages) for solutions.
:::

## Use Shorthands

`createHighlighter` and `createHighlighterCore` load all the themes and languages **upfront** to ensure subsequent highlight operations are synchronous. This can add significant overhead to startup time, especially when you have a lot of themes and languages. Shorthands abstract the theme and language loading process and maintain an internal highlighter instance underneath, only loading the necessary themes and languages when needed. When your highlighting process can be asynchronous, you can use shorthands to reduce startup time.

```ts
import { codeToHtml } from 'shiki'

// Only `javascript` and `nord` will be loaded when calling `codeToHtml`
const html = await codeToHtml('const a = 1', {
  lang: 'javascript',
  theme: 'nord'
})
```

You can also create your own shorthands with fine-grained bundles. Check out the [Create Shorthands with Fine-Grained Bundles](/guide/shorthands#create-shorthands-with-fine-grained-bundles) section for more details.

## JavaScript Engine and Pre-compiled Languages

Shiki provides [two engines](/guide/regex-engines) for executing regular expressions: [`JavaScript`](/guide/regex-engines#javascript-regexp-engine) and [`Oniguruma`](/guide/regex-engines#oniguruma-engine). The Oniguruma engine is WebAssembly-based and compiled from C code, and `JavaScript` is a pure JavaScript engine that translates Oniguruma-flavored regexes to JavaScript regexes.

If you are bundling Shiki for the web, using the JavaScript engine results in a smaller bundle size and faster startup time. The [precompiled languages](/guide/regex-engines#pre-compiled-languages) can further reduce bundle size and startup time, if your target browsers support the latest RegExp features.

Check the [RegExp Engines](/guide/regex-engines) guide for more details.

## Long Lines

Some grammars get much slower on very long lines, such as minified code or large literals. To prevent a single line from blocking highlighting, Shiki stops tokenizing a line after 500ms (the `tokenizeTimeLimit` option). No error or warning is raised, and the remainder of that line is left without further tokenization. Because the incomplete grammar state is passed to the next line, multi-line constructs (such as strings or block comments) on the timed-out line can also affect following lines.

The limit is checked between regex searches, including the searches that tokenize the inside of captures. A single search that is already running can't be interrupted, so a pattern with catastrophic backtracking can still take longer than the limit on some inputs. If you highlight untrusted input, also set `tokenizeMaxLineLength` (see below), or highlight in a [worker](#use-workers) that you terminate when it doesn't answer in time.

The limit is wall-clock time. If you highlight on a busy machine (for example during a parallel build), lines that are normally fast can reach it and lose highlighting. If that happens, increase the limit:

```ts
const html = await codeToHtml(code, {
  lang: 'ts',
  theme: 'nord',
  tokenizeTimeLimit: 5000, // ms per line, `0` disables the limit
})
```

If your input can contain very long lines, such as minified code, also set `tokenizeMaxLineLength` so those lines are skipped instead of tokenized:

```ts
const html = await codeToHtml(code, {
  lang: 'js',
  theme: 'nord',
  tokenizeMaxLineLength: 1000, // longer lines are returned as a single uncolored token
})
```

## Use Workers

Shiki highlights code using regular expressions, which can be CPU-intensive. You can offload the highlighting work to a Web Worker/Node Worker to avoid blocking the main thread.

::: info

A worker moves highlighting off the main thread, but it does not reduce the total work. Use it when highlighting would otherwise block the UI.

:::

For browser bundlers such as Vite and webpack 5, create a module worker with the standard `new URL(..., import.meta.url)` form. The worker can keep one highlighter instance and reuse it for each request.

```ts
// shiki-worker.ts
import type { HighlighterCore } from 'shiki/core'
import { createHighlighterCore } from 'shiki/core'
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript'

interface HighlightRequest {
  id: number
  code: string
  lang: string
}

let highlighter: Promise<HighlighterCore> | undefined

function getHighlighter() {
  return (highlighter ??= createHighlighterCore({
    themes: [import('@shikijs/themes/github-dark')],
    langs: [import('@shikijs/langs/typescript')],
    engine: createJavaScriptRegexEngine()
  }))
}

globalThis.onmessage = async (event: MessageEvent<HighlightRequest>) => {
  const { id, code, lang } = event.data
  const instance = await getHighlighter()
  globalThis.postMessage({
    id,
    html: instance.codeToHtml(code, { lang, theme: 'github-dark' })
  })
}
```

The main thread can match each response to its request by ID, so multiple highlights can be in flight at once:

```ts
// main.ts
interface HighlightResponse {
  id: number
  html: string
}

const worker = new Worker(new URL('./shiki-worker.ts', import.meta.url), { type: 'module' })
const pending = new Map<number, (html: string) => void>()
let nextId = 0

worker.onmessage = (event: MessageEvent<HighlightResponse>) => {
  pending.get(event.data.id)?.(event.data.html)
  pending.delete(event.data.id)
}

export function highlight(code: string, lang: string): Promise<string> {
  const id = nextId++
  return new Promise((resolve) => {
    pending.set(id, resolve)
    worker.postMessage({ id, code, lang })
  })
}
```

The example loads only TypeScript and the GitHub Dark theme. Add imports for any other languages and themes you use. The JavaScript regex engine avoids loading the Oniguruma WebAssembly binary, which can reduce worker startup and bundle size; see [RegExp Engines](/guide/regex-engines) for its compatibility trade-offs. If TypeScript reports that `onmessage` or `postMessage` is unknown on `globalThis`, include `webworker` in the TypeScript `lib` option for the worker's configuration.
