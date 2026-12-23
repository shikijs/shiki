import type { StateStack, StateStackImpl } from '@shikijs/vscode-textmate'
import type monacoNs from 'monaco-editor-core'

export class TokenizerState implements monacoNs.languages.IState {
  constructor(
    private _ruleStack: StateStack,
  ) { }

  public get ruleStack(): StateStack {
    return this._ruleStack
  }

  public clone(): TokenizerState {
    return new TokenizerState(this._ruleStack)
  }

  public equals(other: monacoNs.languages.IState): boolean {
    if (!(other instanceof TokenizerState) || !this._ruleStack.equals(other._ruleStack))
      return false

    // StateStack.equals ignores whether a begin rule consumed the newline.
    // This affects \G on the next line, including after a nested rule ends.
    let a = this._ruleStack as StateStackImpl | null
    let b = other._ruleStack as StateStackImpl | null
    while (a !== b) {
      if (!a || !b || a.beginRuleCapturedEOL !== b.beginRuleCapturedEOL)
        return false
      a = a.parent
      b = b.parent
    }
    return true
  }
}
