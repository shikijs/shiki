import type { LanguageRegistration, PatternScanner, RegexEngine } from '@shikijs/types'
import type { IOnigLib, RegistryOptions } from '@shikijs/vscode-textmate'

export class Resolver implements RegistryOptions {
  private readonly _langs = new Map<string, LanguageRegistration>()
  private readonly _scopeToLang = new Map<string, LanguageRegistration>()
  private readonly _injections = new Map<string, string[]>()

  private readonly _onigLib: IOnigLib

  // Time limit (ms) of the line being tokenized, or `0` when there is no limit.
  private _timeLimit = 0
  // `Date.now()` after which scanners report no match, or `0` until the first search of the line.
  private _deadline = 0
  private _timedOut = false

  constructor(engine: RegexEngine, langs: LanguageRegistration[]) {
    this._onigLib = {
      createOnigScanner: (patterns) => {
        const scanner = engine.createScanner(patterns)
        // A search that is already running can't be interrupted, but no new one starts past the deadline
        const wrapped: PatternScanner = {
          findNextMatchSync: (string, startPosition, options) => {
            if (this._timeLimit > 0) {
              const now = Date.now()
              if (this._deadline === 0) {
                this._deadline = now + this._timeLimit
              }
              else if (now > this._deadline) {
                this._timedOut = true
                return null
              }
            }
            return scanner.findNextMatchSync(string, startPosition, options)
          },
        }
        if (typeof scanner.dispose === 'function')
          wrapped.dispose = () => scanner.dispose!()
        return wrapped
      },
      createOnigString: s => engine.createString(s),
    }
    langs.forEach(i => this.addLanguage(i))
  }

  /**
   * Run a line tokenization with a scanner-level deadline so capture retokenization
   * (which TextMate runs without a time limit) also stops at `timeLimit`.
   * @internal
   */
  public _runWithTimeLimit<T extends { stoppedEarly: boolean }>(timeLimit: number | undefined, fn: () => T): T {
    if (!timeLimit || timeLimit <= 0)
      return fn()
    const previousLimit = this._timeLimit
    const previousDeadline = this._deadline
    const previousTimedOut = this._timedOut
    this._timeLimit = timeLimit
    this._deadline = 0
    this._timedOut = false
    try {
      const result = fn()
      if (this._timedOut)
        result.stoppedEarly = true
      return result
    }
    finally {
      this._timeLimit = previousLimit
      this._deadline = previousDeadline
      this._timedOut = previousTimedOut
    }
  }

  public get onigLib(): IOnigLib {
    return this._onigLib
  }

  public getLangRegistration(langIdOrAlias: string): LanguageRegistration {
    return this._langs.get(langIdOrAlias)!
  }

  public loadGrammar(scopeName: string): any {
    return this._scopeToLang.get(scopeName)!
  }

  public addLanguage(l: LanguageRegistration): void {
    this._langs.set(l.name, l)
    if (l.aliases) {
      l.aliases.forEach((a) => {
        this._langs.set(a, l)
      })
    }
    this._scopeToLang.set(l.scopeName, l)
    if (l.injectTo) {
      l.injectTo.forEach((i) => {
        if (!this._injections.get(i))
          this._injections.set(i, [])
        if (!this._injections.get(i)!.includes(l.scopeName))
          this._injections.get(i)!.push(l.scopeName)
      })
    }
  }

  public getInjections(scopeName: string): string[] | undefined {
    const scopeParts = scopeName.split('.')
    let injections: string[] = []
    for (let i = 1; i <= scopeParts.length; i++) {
      const subScopeName = scopeParts.slice(0, i).join('.')
      injections = [
        ...injections,
        ...(this._injections.get(subScopeName) || []),
      ]
    }
    return injections
  }
}
