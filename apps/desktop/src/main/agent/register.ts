import { MANDARIN_SYSTEM_PROMPT, SYSTEM_PROMPT } from './persona'
import type { ChineseDictionary } from '../chinese-dictionary'
import { BrowserWindow, net } from 'electron'
import type Database from 'better-sqlite3'
import { IPC, type AgentEvent } from '@engclaw/ipc-contract'
import { parseSoundedWords, similarWords, type SoundedWord } from '@engclaw/dictionary'
import { handle } from '../ipc'
import type { ProviderConfig } from '../llm/provider'
import type { Store } from '../store'
import { AgentService } from './service'
import { agentDictionarySource } from './dictionary-source'
import { lookupDictionaryTool, practiceHistoryTool } from './info-tools'

export function registerAgentHandlers(
  providerConfig: () => ProviderConfig | null,
  store: Store,
  openDictionary: () => Database.Database,
  chinese: ChineseDictionary,
  /** The shipped list of words and pronunciations; read on first use. */
  readSoundedWords: () => string,
): AgentService {
  const emit = (e: AgentEvent): void => {
    for (const w of BrowserWindow.getAllWindows()) w.webContents.send(IPC.agentEvent, e)
  }
  const service = new AgentService({
    systemPrompt: () =>
      store.settings.get().learningLanguage === 'zh' ? MANDARIN_SYSTEM_PROMPT : SYSTEM_PROMPT,
    store: store.agent,
    config: providerConfig,
    fetchFn: (url, init) => net.fetch(url, init),
    emit,
    tools: {
      lookup_dictionary: lookupDictionaryTool(
        agentDictionarySource(openDictionary, chinese, () => store.settings.get().learningLanguage),
      ),
      get_practice_history: practiceHistoryTool({
        recent: (n) => store.history.list(n, 0, undefined, store.settings.get().learningLanguage),
      }),
    },
  })
  handle(IPC.agentSend, (req) => service.send(req))
  handle(IPC.agentCancel, async ({ requestId }) => {
    await service.cancel(requestId)
    return null
  })
  handle(IPC.agentMessages, ({ conversationId }) => service.messages(conversationId))
  handle(IPC.agentFindings, (req) => {
    service.setFindings(req)
    return null
  })
  let sounded: SoundedWord[] | undefined
  const meanings = agentDictionarySource(openDictionary, chinese, () => 'en')
  handle(IPC.agentSimilarWords, ({ word }) => {
    sounded ??= parseSoundedWords(readSoundedWords())
    return similarWords(word, sounded).map((w) => {
      const meaning = meanings.lookup(w.word)?.senses[0]?.definition.slice(0, 120)
      return { ...w, ...(meaning ? { meaning } : {}) }
    })
  })
  handle(IPC.agentList, () => service.conversations())
  return service
}
