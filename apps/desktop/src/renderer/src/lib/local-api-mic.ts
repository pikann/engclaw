// Runs in the hidden window that records for the Local API (ENGC-344).
import type { LocalApiMicCommand, LocalApiMicReply } from '@engclaw/ipc-contract'
import { classifyMicError } from './audio/errors'
import { Recorder } from './audio/recorder'

type Bridge = Pick<typeof window.engclaw.localApi, 'micReady' | 'micReply' | 'onMicCommand'>

const errorCode = (e: unknown): Extract<LocalApiMicReply, { ok: false }>['error'] => {
  // Chromium's name for a device another app holds.
  if (e instanceof Error && e.name === 'NotReadableError') return 'busy'
  const reason = classifyMicError(e)
  if (reason === 'notfound') return 'not-found'
  return reason === 'denied' ? 'denied' : 'failed'
}

/** Answers the main process's microphone commands. Returns a function that stops listening. */
export function serveLocalApiMic(
  bridge: Bridge,
  create = () => new Recorder({ silenceAutoStop: false }),
) {
  let recorder: Recorder | null = null

  async function run({ id, action }: LocalApiMicCommand): Promise<void> {
    // Swapped before any await, so a command arriving meanwhile acts on the right recorder.
    const previous = recorder
    const next = action === 'start' ? create() : null
    recorder = next
    try {
      if (next) {
        await previous?.stop()
        // A stopped Recorder releases what it opens, so this is safe after a cancel.
        await next.start()
        await bridge.micReply({ id, ok: true })
        return
      }
      const recording = await previous?.stop()
      if (action === 'stop')
        await bridge.micReply({
          id,
          ok: true,
          samples: recording?.samples as Float32Array<ArrayBuffer> | undefined,
        })
    } catch (e) {
      await next?.stop().catch(() => undefined)
      if (recorder === next) recorder = null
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
