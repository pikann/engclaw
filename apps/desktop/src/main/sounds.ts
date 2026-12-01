import { soundById } from '@engclaw/game'
import { IPC } from '@engclaw/ipc-contract'
import { handle } from './ipc'
import type { SoundProgressStore } from './store/sound-progress'

export function registerSoundHandlers(progress: SoundProgressStore): void {
  handle(IPC.soundsProgress, () => ({ progress: progress.list() }))
  handle(IPC.soundsRecord, ({ sound, ...result }) => {
    if (!soundById(sound)) throw new Error('Unknown sound')
    if (!progress.isUnlocked(sound)) throw new Error('Sound is locked')
    return progress.record(sound, result)
  })
}
