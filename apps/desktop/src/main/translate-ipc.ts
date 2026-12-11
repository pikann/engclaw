import { net } from 'electron'
import { IPC, type TranslationShown } from '@engclaw/ipc-contract'
import { handle } from './ipc'
import { Analyzer } from './llm/analyze'
import type { ProviderConfig } from './llm/provider'
import { Translator } from './llm/translate'
import type { Store } from './store'

/** The translator, the analyser and their history, shared by the main window and the quick window. */
export function registerTranslateHandlers(
  providerConfig: () => ProviderConfig | null,
  store: Store,
  appLanguage: () => string,
): { handOff: (entry: TranslationShown) => void } {
  // Kept in memory only, until the main window takes it.
  let handoff: TranslationShown | null = null
  handle(IPC.translateTakeHandoff, () => {
    const taken = handoff
    handoff = null
    return taken
  })
  const translator = new Translator({
    loadConfig: providerConfig,
    fetch: (url, init) => net.fetch(url, init),
    appLanguage,
  })
  handle(IPC.translateRun, async (request) => {
    const result = await translator.run(request)
    if (result.ok && store.settings.get().saveTranslations) {
      const { text, context = '', source, target } = request
      store.translations.add({ text, context, source, target, result })
    }
    return result
  })
  handle(IPC.translateCancel, ({ requestId }) => {
    translator.cancel(requestId)
    return null
  })
  // Converse grammar feedback (ENGC-278): kept with the message, never in the translation history.
  handle(IPC.agentGrammar, async (request) => {
    const result = await translator.grammar(request)
    const { conversationId, messageId } = request
    if (result.ok && conversationId && messageId !== undefined)
      store.agent.setGrammar(conversationId, messageId, result.feedback)
    return result
  })
  handle(IPC.agentGrammarCancel, ({ requestId }) => {
    translator.cancel(requestId)
    return null
  })
  const analyzer = new Analyzer({
    loadConfig: providerConfig,
    fetch: (url, init) => net.fetch(url, init),
  })
  handle(IPC.analyzeRun, async (request) => {
    const result = await analyzer.run(request)
    if (result.ok && store.settings.get().saveTranslations) {
      const { text, context = '', language, appLanguage } = request
      store.translations.add({
        kind: 'analysis',
        text,
        context,
        source: language,
        target: appLanguage,
        result,
      })
    }
    return result
  })
  handle(IPC.analyzeCancel, ({ requestId }) => {
    analyzer.cancel(requestId)
    return null
  })
  handle(IPC.translateHistory, () => store.translations.list())
  handle(IPC.translateHistoryDelete, ({ id }) => {
    store.translations.remove(id)
    return null
  })
  handle(IPC.translateHistoryClear, () => {
    store.translations.clear()
    return null
  })
  return { handOff: (entry) => void (handoff = entry) }
}
