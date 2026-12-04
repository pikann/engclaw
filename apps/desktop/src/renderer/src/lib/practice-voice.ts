import { useSyncExternalStore } from 'react'
import type { PracticeVoice } from '@engclaw/ipc-contract'

// The saved practice voice, shared by every control on screen.
let current: PracticeVoice = 'female'
const listeners = new Set<() => void>()

function publish(voice: PracticeVoice): void {
  if (voice === current) return
  current = voice
  for (const listener of listeners) listener()
}

/** Reads the saved voice again, e.g. after all data was deleted. */
export async function refreshPracticeVoice(): Promise<void> {
  try {
    const settings = await window.engclaw?.app?.getSettings()
    if (settings) publish(settings.practiceVoice)
  } catch (e) {
    console.error('[practice-voice] could not read the setting', e)
  }
}

export async function choosePracticeVoice(voice: PracticeVoice): Promise<void> {
  // At once: the save reaches the main process before any request to speak that follows.
  publish(voice)
  try {
    await window.engclaw.app.updateSettings({ practiceVoice: voice })
  } catch (e) {
    console.error('[practice-voice] could not save the setting', e)
    await refreshPracticeVoice()
  }
}

function subscribe(listener: () => void): () => void {
  if (listeners.size === 0) void refreshPracticeVoice()
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const usePracticeVoice = (): PracticeVoice =>
  useSyncExternalStore(
    subscribe,
    () => current,
    () => current,
  )
