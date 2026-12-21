# Comparison with Other Libraries

Shiki is often compared to other popular syntax highlighting libraries like [Prism.js](https://prismjs.com/) and [Highlight.js](https://highlightjs.org/).

## Summary

| Feature       | Shiki                                                         | Prism.js / Highlight.js   |
| ------------- | ------------------------------------------------------------- | ------------------------- |
| **Engine**    | TextMate Grammars (Oniguruma WASM or JavaScript RegExp)       | Custom RegExp definitions |
| **Accuracy**  | High (same grammars as VS Code)                               | Good                      |
| **Themes**    | VS Code Themes                                                | CSS stylesheets           |
| **Languages** | VS Code TextMate Grammars                                     | Built-in / Plugins        |
| **Output**    | Inline styles, CSS variables, classes, HAST, or tokens        | HTML with CSS classes     |
| **Runtime**   | Node.js, Edge, and Browsers (WASM or zero-WASM JS engine)     | Browser / Node.js         |
| **Bundle**    | Flexible (fine-grained bundles & precompiled langs available) | Lightweight               |

## Why Shiki?

### Accuracy

Shiki uses the same TextMate grammars as VS Code, producing editor-grade highlighting that handles complex language constructs and embedded languages (such as Vue SFCs, Markdown code fences, or JSX) reliably.

### Zero CSS Required (with Flexible Output)

By default, Shiki generates HTML with inline styles, so highlighted code works out of the box without loading extra theme CSS. When you need class-based styling or strict CSP compliance, Shiki also supports [CSS Variables themes](/guide/theme-colors#css-variables-theme), [dual themes](/guide/dual-themes), and `transformerStyleToClass`.

### Ecosystem

Because Shiki supports standard TextMate grammars and VS Code themes, you can use hundreds of bundled languages and themes or load any custom VS Code theme or grammar directly.

### Flexible Engines and Bundles

While Shiki supports the Oniguruma WebAssembly engine for full TextMate compatibility, it also ships a pure [JavaScript RegExp engine](/guide/regex-engines#javascript-regexp-engine) (no WASM required), [precompiled languages](/guide/regex-engines#pre-compiled-languages), and [fine-grained bundles](/guide/bundles#fine-grained-bundle) so you only ship what you use.

## When to Consider Alternatives

### Ultra-Minimal Client-Side Bundles

Even with the JavaScript RegExp engine and fine-grained bundles, TextMate grammars are generally larger than Prism.js or Highlight.js grammar definitions. If your priority is the smallest possible client-side bundle for basic highlighting, Prism.js or Highlight.js may be a better fit.

### Highlighting Arbitrary Unknown Languages in the Browser

If you need synchronous, zero-configuration auto-detection across many arbitrary languages directly in the browser without pre-loading grammars, Highlight.js is built around that workflow. For static site generation (SSG), server-side rendering (SSR), or known language sets, Shiki usually delivers higher accuracy with zero runtime cost on the client.
