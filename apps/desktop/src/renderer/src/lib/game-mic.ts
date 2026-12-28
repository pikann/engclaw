// Runs in the hidden window that records for Engclaw World (ENGC-344).
import type { GameMicCommand, GameMicReply } from '@engclaw/ipc-contract'
import { classifyMicError } from './audio/errors'
import { Recorder } from './audio/recorder'

type Bridge = Pick<typeof window.engclaw.game3d, 'micReady' | 'micReply' | 'onMicCommand'>

const errorCode = (e: unknown): Extract<GameMicReply, { ok: false }>['error'] => {
  // Chromium's name for a device another app holds.
  if (e instanceof Error && e.name === 'NotReadableError') return 'busy'
  const reason = classifyMicError(e)
  if (reason === 'notfound') return 'not-found'
  return reason === 'denied' ? 'denied' : 'failed'
}

/** Answers the main process's microphone commands. Returns a function that stops listening. */
export function serveGameMic(
  bridge: Bridge,
  create = () => new Recorder({ silenceAutoStop: false }),
) {
  let recorder: Recorder | null = null

  async function run({ id, action }: GameMicCommand): Promise<void> {
    try {
      if (action === 'start') {
        await recorder?.stop()
        const next = create()
        recorder = next
        await next.start()
        await bridge.micReply({ id, ok: true })
        return
      }
      const current = recorder
      recorder = null
      const recording = await current?.stop()
      if (action === 'stop')
        await bridge.micReply({
          id,
          ok: true,
          samples: recording?.samples as Float32Array<ArrayBuffer> | undefined,
        })
    } catch (e) {
      await recorder?.stop().catch(() => undefined)
      recorder = null
      await bridge.micReply({ id, ok: false, error: errorCode(e) })
    }
  }

  const unsubscribe = bridge.onMicCommand((command) => void run(command))
  void bridge.micReady()
  return () => {
    unsubscribe()
    void recorder?.stop()
  }
}
