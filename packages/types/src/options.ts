import type { DecorationOptions } from './decorations'
import type { RegexEngine } from './engines'
import type { LanguageInput, LanguageRegistration, SpecialLanguage } from './langs'
import type { SpecialTheme, ThemeInput, ThemeRegistrationAny } from './themes'
import type { TokenizeWithThemeOptions, TokensResult } from './tokens'
import type { TransformerOptions, TransformerOptionsAsync } from './transformers'
import type { Awaitable, MaybeArray, StringLiteralUnion } from './utils'

export interface HighlighterCoreOptions<Sync extends boolean = false> {
  /**
   * Custom RegExp engine.
   */
  engine: Sync extends true ? RegexEngine : Awaitable<RegexEngine>
  /**
   * Theme names, or theme registration objects to be loaded upfront.
   */
  themes?: (Sync extends true ? MaybeArray<ThemeRegistrationAny>[] : ThemeInput[]) | undefined
  /**
   * Language names, or language registration objects to be loaded upfront.
   */
  langs?: (Sync extends true ? MaybeArray<LanguageRegistration>[] : LanguageInput[]) | undefined
  /**
   * Alias of languages
   * @example { 'my-lang': 'javascript' }
   */
  langAlias?: Record<string, string> | undefined
  /**
   * Emit console warnings to alert users of potential issues.
   * @default true
   */
  warnings?: boolean | undefined
}

export interface BundledHighlighterOptions<L extends string, T extends string> extends Pick<HighlighterCoreOptions, 'warnings'> {
  /**
   * Custom RegExp engine.
   */
  engine?: Awaitable<RegexEngine> | undefined
  /**
   * Theme registation
   *
   * @default []
   */
  themes: (ThemeInput | StringLiteralUnion<T> | SpecialTheme)[]
  /**
   * Language registation
   *
   * @default []
   */
  langs: (LanguageInput | StringLiteralUnion<L> | SpecialLanguage)[]
  /**
   * Alias of languages
   * @example { 'my-lang': 'javascript' }
   */
  langAlias?: Record<string, StringLiteralUnion<L>> | undefined
}

export interface CodeOptionsSingleTheme<Themes extends string = string> {
  theme: ThemeRegistrationAny | StringLiteralUnion<Themes>
}

export interface CodeOptionsMultipleThemes<Themes extends string = string> {
  /**
   * A map of color names to themes.
   * This allows you to specify multiple themes for the generated code.
   *
   * ```ts
   * highlighter.codeToHtml(code, {
   *   lang: 'js',
   *   themes: {
   *     light: 'vitesse-light',
   *     dark: 'vitesse-dark',
   *   }
   * })
   * ```
   *
   * Will generate:
   *
   * ```html
   * <span style="color:#111;--shiki-dark:#fff;">code</span>
   * ```
   *
   * @see https://shiki.style/guide/dual-themes
   */
  themes: Partial<Record<string, ThemeRegistrationAny | StringLiteralUnion<Themes>>>

  /**
   * The default theme applied to the code (via inline `color` style).
   * The rest of the themes are applied via CSS variables, and toggled by CSS overrides.
   *
   * For example, if `defaultColor` is `light`, then `light` theme is applied to the code,
   * and the `dark` theme and other custom themes are applied via CSS variables:
   *
   * ```html
   * <span style="color:#{light};--shiki-dark:#{dark};--shiki-custom:#{custom};">code</span>
   * ```
   *
   * When set to `false`, no default styles will be applied, and totally up to users to apply the styles:
   *
   * ```html
   * <span style="--shiki-light:#{light};--shiki-dark:#{dark};--shiki-custom:#{custom};">code</span>
   * ```
   *
   * When set to `light-dark()`, the default color will be rendered as `light-dark(#{light}, #{dark})`.
   *
   * ```html
   * <span style="color:light-dark(#{light}, #{dark});--shiki-dark:#{dark};--shiki-custom:#{custom};">code</span>
   * ```
   *
   * @default 'light'
   */
  defaultColor?: StringLiteralUnion<'light' | 'dark'> | 'light-dark()' | false | undefined

  /**
   * The strategy to render multiple colors.
   *
   * - `css-vars`: Render the colors via CSS variables.
   * - `none`: Do not render the colors, only use the default color.
   *
   * @default 'css-vars'
   */
  colorsRendering?: 'css-vars' | 'none' | undefined

  /**
   * Prefix of CSS variables used to store the color of the other theme.
   *
   * @default '--shiki-'
   */
  cssVariablePrefix?: string | undefined
}

export type CodeOptionsThemes<Themes extends string = string>
  = | CodeOptionsSingleTheme<Themes>
    | CodeOptionsMultipleThemes<Themes>

export type CodeToHastOptions<Languages extends string = string, Themes extends string = string>
  = & CodeToHastOptionsCommon<Languages>
    & CodeOptionsThemes<Themes>
    & CodeOptionsMeta

export type CodeToHastOptionsAsync<Languages extends string = string, Themes extends string = string>
  = & Omit<CodeToHastOptionsCommon<Languages>, 'transformers'>
    & TransformerOptionsAsync
    & CodeOptionsThemes<Themes>
    & CodeOptionsMeta

export interface CodeToHastOptionsCommon<Languages extends string = string>
  extends
  TransformerOptions,
  DecorationOptions,
  Pick<TokenizeWithThemeOptions, 'colorReplacements' | 'tokenizeMaxLineLength' | 'tokenizeTimeLimit' | 'grammarState' | 'grammarContextCode' | 'includeExplanation'> {

  /**
   * Data to be added to the root `<pre>` element.
   */
  data?: Record<string, unknown> | undefined

  /**
   * The grammar name for the code.
   */
  lang: StringLiteralUnion<Languages | SpecialLanguage>

  /**
   * Custom style string to be applied to the root `<pre>` element.
   *
   * When set to `false`, no style will be applied.
   */
  rootStyle?: string | false | undefined

  /**
   * Merge whitespace tokens to saving extra `<span>`.
   *
   * When set to true, it will merge whitespace tokens with the next token.
   * When set to false, it keep the output as-is.
   * When set to `never`, it will force to separate leading and trailing spaces from tokens.
   *
   * @default true
   */
  mergeWhitespaces?: boolean | 'never' | undefined

  /**
   * Merge consecutive tokens with the same style to reduce the number of DOM nodes.
   * This can improve rendering performance but may affect the structure of the output.
   *
   * @default false
   */
  mergeSameStyleTokens?: boolean | undefined

  /**
   * The structure of the generated HAST and HTML.
   *
   * - `classic`: The classic structure with `<pre>` and `<code>` elements, each line wrapped with a `<span class="line">` element.
   * - `inline`: All tokens are rendered as `<span>`, line breaks are rendered as `<br>`. No `<pre>` or `<code>` elements. Default forground and background colors are not applied.
   *
   * @default 'classic'
   */
  structure?: 'classic' | 'inline' | undefined

  /**
   * Tab index of the root `<pre>` element.
   *
   * Set to `false` to disable tab index.
   *
   * @default 0
   */
  tabindex?: number | string | false | undefined
}

export interface CodeOptionsMeta {
  /**
   * Meta data passed to Shiki, usually used by plugin integrations to pass the code block header.
   *
   * Key values in meta will be serialized to the attributes of the root `<pre>` element.
   *
   * Keys starting with `_` will be ignored.
   *
   * A special key `__raw` key will be used to pass the raw code block header (if the integration supports it).
   */
  meta?: {
    /**
     * Raw string of the code block header.
     */
    __raw?: string | undefined
    [key: string]: any
  } | undefined
}

export interface CodeToHastRenderOptionsCommon extends TransformerOptions, Omit<TokensResult, 'tokens'> {
  lang?: string | undefined
  langId?: string | undefined
}

export type CodeToHastRenderOptions = CodeToHastRenderOptionsCommon & CodeToHastOptions

export type CodeToHastRenderOptionsAsync
  = & Omit<CodeToHastRenderOptionsCommon, 'transformers'>
    & TransformerOptionsAsync
    & CodeToHastOptionsAsync
