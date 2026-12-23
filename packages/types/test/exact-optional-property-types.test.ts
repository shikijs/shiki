import { resolve } from 'node:path'
import ts from 'typescript'
import { expect, it } from 'vitest'

it('supports exactOptionalPropertyTypes and preserves RequireKeys', () => {
  const virtualFile = resolve(import.meta.dirname, '__exact-optional-property-types__.ts')
  const source = /* ts */ `
import type {
  BundledHighlighterOptions,
  CodeToHastOptions,
  CodeToHastOptionsAsync,
  CodeToTokensBaseOptions,
  CodeToTokensOptions,
  CodeToTokensWithThemesOptions,
  DecorationItem,
  GrammarState,
  HighlighterCoreOptions,
  LanguageRegistration,
  RegexEngine,
  RequireKeys,
  ShikiTransformer,
  ShikiTransformerAsync,
  ThemeRegistrationResolved,
  ThemedToken,
  TokensResult,
} from '../src/index'

declare function toTokens(options: CodeToTokensOptions<'ts', 'github-dark'>): TokensResult
declare function toHast(options: CodeToHastOptions<'ts', 'github-dark'>): void
declare function toHastAsync(options: CodeToHastOptionsAsync<'ts', 'github-dark'>): void
declare function createCore(options: HighlighterCoreOptions): void
declare function createBundled(options: BundledHighlighterOptions<'ts', 'github-dark'>): void

declare const maybeState: GrammarState | undefined
declare const maybeString: string | undefined
declare const maybeBool: boolean | undefined
declare const maybeNum: number | undefined
declare const maybeEngine: RegexEngine | undefined
declare const maybeTransformers: ShikiTransformer[] | undefined
declare const maybeAsyncTransformers: (ShikiTransformer | ShikiTransformerAsync)[] | undefined
declare const maybeDecorations: DecorationItem[] | undefined
declare const maybeTransformer: ShikiTransformer
declare const maybeAsyncTransformer: ShikiTransformerAsync

toTokens({
  lang: 'ts',
  theme: 'github-dark',
  grammarState: maybeState,
  grammarContextCode: maybeString,
  includeExplanation: maybeBool,
  tokenizeMaxLineLength: maybeNum,
  tokenizeTimeLimit: maybeNum,
  colorReplacements: undefined,
})

toHast({
  lang: 'ts',
  themes: { light: 'github-dark', dark: undefined },
  defaultColor: undefined,
  colorsRendering: undefined,
  cssVariablePrefix: maybeString,
  data: undefined,
  rootStyle: undefined,
  mergeWhitespaces: maybeBool,
  mergeSameStyleTokens: maybeBool,
  structure: undefined,
  tabindex: undefined,
  meta: { __raw: maybeString },
  transformers: maybeTransformers,
  decorations: maybeDecorations,
  grammarState: maybeState,
})

toHastAsync({
  lang: 'ts',
  theme: 'github-dark',
  transformers: maybeAsyncTransformers,
  decorations: maybeDecorations,
  grammarState: maybeState,
})

createCore({
  engine: maybeEngine!,
  themes: undefined,
  langs: undefined,
  langAlias: undefined,
  warnings: maybeBool,
})

createBundled({
  engine: maybeEngine,
  themes: [],
  langs: [],
  langAlias: undefined,
  warnings: maybeBool,
})

const decoration: DecorationItem = {
  start: 0,
  end: 1,
  tagName: maybeString,
  properties: undefined,
  transform: undefined,
  alwaysWrap: maybeBool,
}

const transformer: ShikiTransformer = {
  name: maybeString,
  enforce: undefined,
  preprocess: maybeTransformer.preprocess,
  tokens: maybeTransformer.tokens,
  root: maybeTransformer.root,
  pre: maybeTransformer.pre,
  code: maybeTransformer.code,
  line: maybeTransformer.line,
  span: maybeTransformer.span,
  postprocess: maybeTransformer.postprocess,
}

const asyncTransformer: ShikiTransformerAsync = {
  name: maybeString,
  enforce: undefined,
  preprocess: maybeAsyncTransformer.preprocess,
  tokens: maybeAsyncTransformer.tokens,
  root: maybeAsyncTransformer.root,
  pre: maybeAsyncTransformer.pre,
  code: maybeAsyncTransformer.code,
  line: maybeAsyncTransformer.line,
  span: maybeAsyncTransformer.span,
  postprocess: maybeAsyncTransformer.postprocess,
}

const langReg: LanguageRegistration = {
  name: 'test',
  scopeName: 'source.test',
  patterns: [],
  repository: {},
  displayName: maybeString,
  aliases: undefined,
  embeddedLangs: undefined,
  embeddedLanguages: undefined,
  embeddedLangsLazy: undefined,
  balancedBracketSelectors: undefined,
  unbalancedBracketSelectors: undefined,
  foldingStartMarker: maybeString,
  foldingStopMarker: maybeString,
  injectTo: undefined,
}

const themeReg: ThemeRegistrationResolved = {
  name: 'test',
  type: 'dark',
  settings: [],
  fg: '#fff',
  bg: '#000',
  displayName: maybeString,
  tokenColors: undefined,
  colorReplacements: undefined,
  colors: undefined,
  $schema: maybeString,
  semanticHighlighting: maybeBool,
  semanticTokenColors: undefined,
}

const token: ThemedToken = {
  content: 'x',
  offset: 0,
  type: maybeNum,
  explanation: undefined,
  color: maybeString,
  bgColor: maybeString,
  fontStyle: undefined,
  htmlStyle: undefined,
  htmlAttrs: undefined,
}

const tokensResult: TokensResult = {
  tokens: [[token]],
  fg: maybeString,
  bg: maybeString,
  themeName: maybeString,
  rootStyle: undefined,
  grammarState: maybeState,
}

type RequiredBase = RequireKeys<CodeToTokensBaseOptions<'ts', 'github-dark'>, 'theme' | 'lang'>
const validBase: RequiredBase = { lang: 'ts', theme: 'github-dark', grammarState: maybeState }
// @ts-expect-error lang must not be undefined after RequireKeys
const invalidBaseLang: RequiredBase = { lang: undefined, theme: 'github-dark' }
// @ts-expect-error theme must not be undefined after RequireKeys
const invalidBaseTheme: RequiredBase = { lang: 'ts', theme: undefined }

type RequiredThemes = RequireKeys<CodeToTokensWithThemesOptions<'ts', 'github-dark'>, 'themes' | 'lang'>
const validThemes: RequiredThemes = { lang: 'ts', themes: { light: 'github-dark' }, grammarState: maybeState }
// @ts-expect-error lang must not be undefined after RequireKeys
const invalidThemesLang: RequiredThemes = { lang: undefined, themes: { light: 'github-dark' } }

void [decoration, transformer, asyncTransformer, langReg, themeReg, tokensResult, validBase, invalidBaseLang, invalidBaseTheme, validThemes, invalidThemesLang]
`

  const options: ts.CompilerOptions = {
    strict: true,
    exactOptionalPropertyTypes: true,
    noEmit: true,
    skipLibCheck: true,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    target: ts.ScriptTarget.ESNext,
  }

  const host = ts.createCompilerHost(options)
  const originalGetSourceFile = host.getSourceFile.bind(host)
  const originalFileExists = host.fileExists.bind(host)

  host.fileExists = fileName => resolve(fileName) === virtualFile || originalFileExists(fileName)
  host.getSourceFile = (fileName, languageVersion, onError, shouldCreateNewSourceFile) => {
    if (resolve(fileName) === virtualFile)
      return ts.createSourceFile(fileName, source, languageVersion)
    return originalGetSourceFile(fileName, languageVersion, onError, shouldCreateNewSourceFile)
  }

  const program = ts.createProgram([virtualFile], options, host)
  const diagnostics = ts.getPreEmitDiagnostics(program)
  const messages = diagnostics.map(d => ts.flattenDiagnosticMessageText(d.messageText, '\n'))

  expect(messages).toEqual([])
})
