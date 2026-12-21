# Community Projects

Projects built on Shiki by the community. These are not maintained by the Shiki team; check each project's own documentation and issue tracker for support.

## React

### react-shiki

[react-shiki](https://github.com/AVGVSTVS96/react-shiki) provides a `ShikiHighlighter` component and a `useShikiHighlighter` hook for highlighting code on the client in React. It can render React elements or an HTML string, and supports streamed code.

```bash
npm i react-shiki
```

```tsx
import ShikiHighlighter from 'react-shiki'

function CodeBlock({ code }: { code: string }) {
  return (
    <ShikiHighlighter language="tsx" theme="github-dark">
      {code}
    </ShikiHighlighter>
  )
}
```

For React Server Components, see the [Next.js](/packages/next) page.

## Markdown / MDX

### rehype-pretty-code

[rehype-pretty-code](https://github.com/rehype-pretty/rehype-pretty-code) is a rehype plugin built on Shiki for Markdown and MDX documents, with extra features such as line and word highlighting and titles for code blocks. For the official plugin, see [`@shikijs/rehype`](/packages/rehype).

## Add Your Project

To list a project here, open a pull request that edits this page.
