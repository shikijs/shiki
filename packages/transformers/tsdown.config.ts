import { defineConfig } from 'tsdown'

export default defineConfig({
  entry: [
    'src/index.ts',
    'src/color-highlight.ts',
    'src/inlay-iconify.ts',
  ],
  dts: {
    compilerOptions: {
      paths: {},
    },
  },
  deps: {
    neverBundle: ['hast', 'colorjs.io'],
  },
})
