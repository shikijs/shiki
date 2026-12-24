import type {
  Grammar,
  LanguageRegistration,
  ThemeRegistrationAny,
  ThemeRegistrationResolved,
} from '@shikijs/types'
import type { IGrammarConfiguration, IRawTheme } from '@shikijs/vscode-textmate'
import type { Resolver } from './resolver'
import { ShikiError } from '@shikijs/types'
import { Registry as TextMateRegistry, Theme as TextMateTheme } from '@shikijs/vscode-textmate'
import { resolveLangAlias } from '../utils/alias'
import { normalizeTheme } from './normalize-theme'

export class Registry extends TextMateRegistry {
  private _resolvedThemes: Map<string, ThemeRegistrationResolved> = new Map()
  private _resolvedGrammars: Map<string, Grammar> = new Map()
  private _langMap: Map<string, LanguageRegistration> = new Map()
  private _langGraph: Map<string, LanguageRegistration> = new Map()

  private _textmateThemeCache = new WeakMap<IRawTheme, TextMateTheme>()
  private _loadedThemesCache: string[] | null = null
  private _loadedLanguagesCache: string[] | null = null
  private _alias: Record<string, string>
  private _grammarAlias: Record<string, string> = {}

  constructor(
    private _resolver: Resolver,
    private _themes: ThemeRegistrationResolved[],
    private _langs: LanguageRegistration[],
    alias: Record<string, string> = {},
  ) {
    super(_resolver)

    this._alias = { ...alias }
    this._themes.map(t => this.loadTheme(t))
    this.loadLanguages(this._langs)
  }

  public getTheme(theme: ThemeRegistrationAny | string): ThemeRegistrationResolved | undefined {
    if (typeof theme === 'string')
      return this._resolvedThemes.get(theme)
    else
      return this.loadTheme(theme)
  }

  public loadTheme(theme: ThemeRegistrationAny): ThemeRegistrationResolved {
    const _theme = normalizeTheme(theme)
    if (_theme.name) {
      this._resolvedThemes.set(_theme.name, _theme)
      // Reset cache
      this._loadedThemesCache = null
    }
    return _theme
  }

  public getLoadedThemes(): string[] {
    if (!this._loadedThemesCache) {
      this._loadedThemesCache = [
        ...this._resolvedThemes.keys(),
      ]
    }
    return this._loadedThemesCache
  }

  // Override and re-implement this method to cache the textmate themes as `TextMateTheme.createFromRawTheme`
  // is expensive. Themes can switch often especially for dual-theme support.
  //
  // The parent class also accepts `colorMap` as the second parameter, but since we don't use that,
  // we omit here so it's easier to cache the themes.
  public override setTheme(theme: IRawTheme): void {
    let textmateTheme = this._textmateThemeCache.get(theme)
    if (!textmateTheme) {
      textmateTheme = TextMateTheme.createFromRawTheme(theme)
      this._textmateThemeCache.set(theme, textmateTheme)
    }

    this._syncRegistry.setTheme(textmateTheme)
  }

  public resolveLangAlias(name: string): string {
    return resolveLangAlias(name, this._alias)
  }

  public setLangAlias(alias: string, lang: string | null): void {
    if (lang == null)
      delete this._alias[alias]
    else
      this._alias[alias] = lang
    this._loadedLanguagesCache = null
  }

  public getGrammar(name: string): Grammar | undefined {
    name = this.resolveLangAlias(name)
    name = resolveLangAlias(name, this._grammarAlias)
    return this._resolvedGrammars.get(name)
  }

  // Share the line's time limit with the scanners (see `Resolver#deadline`), so the retokenization
  // of captures, which TextMate runs without a limit, stops at the limit too
  private applyTimeLimit(grammar: Grammar): void {
    const resolver = this._resolver
    const wrap = <T extends (lineText: string, prevState: any, timeLimit?: number) => any>(tokenize: T): T =>
      function (this: Grammar, lineText, prevState, timeLimit) {
        if (!timeLimit || timeLimit <= 0)
          return tokenize.call(this, lineText, prevState, timeLimit)
        const previousLimit = resolver.timeLimit
        const previousDeadline = resolver.deadline
        resolver.timeLimit = timeLimit
        resolver.deadline = 0
        try {
          return tokenize.call(this, lineText, prevState, timeLimit)
        }
        finally {
          resolver.timeLimit = previousLimit
          resolver.deadline = previousDeadline
        }
      } as T
    grammar.tokenizeLine = wrap(grammar.tokenizeLine)
    grammar.tokenizeLine2 = wrap(grammar.tokenizeLine2)
  }

  public loadLanguage(lang: LanguageRegistration): void {
    if (this.getGrammar(lang.name))
      return

    const embeddedLazilyBy = new Set(
      [
        ...this._langMap.values(),
      ]
        .filter(i => i.embeddedLangsLazy?.includes(lang.name)),
    )

    this._resolver.addLanguage(lang)

    const grammarConfig: IGrammarConfiguration = {
      balancedBracketSelectors: lang.balancedBracketSelectors || ['*'],
      unbalancedBracketSelectors: lang.unbalancedBracketSelectors || [],
    }

    this._syncRegistry._rawGrammars.set(lang.scopeName, lang)
    const g = this.loadGrammarWithConfiguration(lang.scopeName, 1, grammarConfig) as Grammar
    g.name = lang.name
    this.applyTimeLimit(g)
    this._resolvedGrammars.set(lang.name, g)
    if (lang.aliases) {
      lang.aliases.forEach((alias) => {
        this._grammarAlias[alias] = lang.name
      })
    }
    // Reset cache
    this._loadedLanguagesCache = null

    // If there is a language that embeds this language lazily, we need to reload it
    for (const e of embeddedLazilyBy)
      this.reloadLanguage(e)

    // TextMate only looks up a grammar's injections the first time its scope is loaded,
    // so grammars loaded before this injection need to be reloaded to pick it up
    if (lang.injectTo) {
      const targets = [
        ...this._langMap.values(),
      ].filter(i =>
        i !== lang
        && this._resolvedGrammars.has(i.name)
        && lang.injectTo!.some(scope => i.scopeName === scope || i.scopeName.startsWith(`${scope}.`))
        && !this.hasCurrentInjections(i.scopeName),
      )
      for (const target of targets)
        this.reloadLanguage(target)
    }
  }

  private hasCurrentInjections(scopeName: string): boolean {
    const loaded = this._syncRegistry?._injectionGrammars?.get(scopeName) || []
    const current = this._resolver.getInjections(scopeName) || []
    return loaded.length === current.length && loaded.every((s, i) => s === current[i])
  }

  private reloadLanguage(lang: LanguageRegistration): void {
    this._syncRegistry?._grammars?.get(lang.scopeName)?.dispose()
    this._resolvedGrammars.delete(lang.name)
    // Reset cache
    this._loadedLanguagesCache = null
    this._syncRegistry?._grammars?.delete(lang.scopeName)
    // The scope is not looked up again on reload, so refresh its injections here
    // instead of dropping them
    this._syncRegistry?._injectionGrammars?.set(lang.scopeName, this._resolver.getInjections(lang.scopeName) || [])
    this.loadLanguage(this._langMap.get(lang.name) || lang)
  }

  public override dispose(): void {
    super.dispose()
    this._resolvedThemes.clear()
    this._resolvedGrammars.clear()
    this._langMap.clear()
    this._langGraph.clear()
    this._loadedThemesCache = null
  }

  public loadLanguages(langs: LanguageRegistration[]): void {
    const previousLangMap = new Map(this._langMap)
    const previousLangGraph = new Map(this._langGraph)

    for (const lang of langs)
      this.resolveEmbeddedLanguages(lang)

    const langsGraphArray = [
      ...this._langGraph.entries(),
    ]

    const missingLangs = langsGraphArray.filter(([_, lang]) => !lang)
    if (missingLangs.length) {
      this._langMap = previousLangMap
      this._langGraph = previousLangGraph

      const dependents = langsGraphArray
        .filter(([_, lang]) => {
          if (!lang)
            return false
          const embedded = lang.embeddedLanguages || lang.embeddedLangs
          return embedded?.some(l => missingLangs.map(([name]) => name).includes(l))
        })
        .filter(lang => !missingLangs.includes(lang))
      throw new ShikiError(`Missing languages ${missingLangs.map(([name]) => `\`${name}\``).join(', ')}, required by ${dependents.map(([name]) => `\`${name}\``).join(', ')}`)
    }

    for (const [_, lang] of langsGraphArray)
      this._resolver.addLanguage(lang)

    for (const [_, lang] of langsGraphArray)
      this.loadLanguage(lang)
  }

  public getLoadedLanguages(): string[] {
    if (!this._loadedLanguagesCache) {
      this._loadedLanguagesCache = [
        ...new Set([
          ...this._resolvedGrammars.keys(),
          ...Object.keys(this._alias),
          ...Object.keys(this._grammarAlias),
        ]),
      ]
    }
    return this._loadedLanguagesCache
  }

  private resolveEmbeddedLanguages(lang: LanguageRegistration): void {
    this._langMap.set(lang.name, lang)
    this._langGraph.set(lang.name, lang)
    const embedded = lang.embeddedLanguages ?? lang.embeddedLangs
    if (embedded) {
      for (const embeddedLang of embedded)
        this._langGraph.set(embeddedLang, this._langMap.get(embeddedLang)!)
    }
  }
}
