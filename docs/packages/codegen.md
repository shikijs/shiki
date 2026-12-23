# shiki-codegen

<Badges name="shiki-codegen" />

Codegen for Shiki to create optimized bundles dedicated for your usage.

## Usage

### CLI

```bash
npx shiki-codegen \
  --langs typescript,javascript,vue \
  --themes light-plus,dark-plus \
  --engine javascript \
  ./shiki.bundle.ts
```

File `shiki.bundle.ts` will be created with the code that you can use in your project.

:::: warning
If you are using a package manager that only lets you import packages listed in your `package.json`, like pnpm, Yarn Plug'n'Play, or Bun with isolated installs, you need to install the `@shikijs/*` packages used by the generated file explicitly:

::: code-group

```sh [pnpm]
pnpm add \
  @shikijs/core \
  @shikijs/langs \
  @shikijs/themes \
  @shikijs/engine-javascript \
  @shikijs/types
```

```sh [yarn]
yarn add \
  @shikijs/core \
  @shikijs/langs \
  @shikijs/themes \
  @shikijs/engine-javascript \
  @shikijs/types
```

```sh [bun]
bun add \
  @shikijs/core \
  @shikijs/langs \
  @shikijs/themes \
  @shikijs/engine-javascript \
  @shikijs/types
```

:::

- For `--engine oniguruma`, install `@shikijs/engine-oniguruma` and `shiki` instead of `@shikijs/engine-javascript`.
- For `--precompiled`, install `@shikijs/langs-precompiled` instead of `@shikijs/langs`.

::::

Then you can use it in your project:

```ts
import { codeToHtml } from './shiki.bundle'

const html = await codeToHtml(code, { lang: 'typescript', theme: 'light-plus' })
```

### Programmatic

You can also use `shiki-codegen` programmatically, and write the generated code to a file:

```ts
import { codegen } from 'shiki-codegen'

const { code } = await codegen({
  langs: ['typescript', 'javascript', 'vue'],
  themes: ['light-plus', 'dark-plus'],
  engine: 'javascript',
  typescript: true
})

// Write the code to a file
```
