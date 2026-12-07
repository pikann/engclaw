import { createContext, useContext, type ReactNode } from 'react'
import type { EngclawApi } from '@engclaw/ipc-contract'

export type DeckApi = EngclawApi['deck']

const Context = createContext<DeckApi | null>(null)

/** The flashcard API: the app's IPC, or the fake one a gallery screen provides. */
export const useDeckApi = (): DeckApi =>
  // Read lazily: tests render without the preload API and never call it.
  useContext(Context) ?? (globalThis.window?.engclaw?.deck as DeckApi)

export function DeckApiProvider({ api, children }: { api: DeckApi; children: ReactNode }) {
  return <Context.Provider value={api}>{children}</Context.Provider>
}
