import { net } from 'electron'
import { IPC } from '@engclaw/ipc-contract'
import { handle } from './ipc'
import type { LlmConfigStore } from './llm/config-store'
import { Translator } from './llm/translate'
import type { Store } from './store'

/** The translator and its history, shared by the main window and the quick window. */
export function registerTranslateHandlers(
  config: LlmConfigStore,
  store: Store,
  appLanguage: () => string,
): void {
  const translator = new Translator({
    loadConfig: () => config.load(),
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
  handle(IPC.translateHistory, () => store.translations.list())
  handle(IPC.translateHistoryDelete, ({ id }) => {
    store.translations.remove(id)
    return null
  })
  handle(IPC.translateHistoryClear, () => {
    store.translations.clear()
    return null
  })
}
