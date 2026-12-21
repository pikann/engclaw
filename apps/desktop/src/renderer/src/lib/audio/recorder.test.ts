import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Recorder } from './recorder'

const stopTrack = vi.fn()
let port: { onmessage?: (e: { data: Float32Array }) => void }

const silence = new Float32Array(128)
const sound = new Float32Array(128).fill(0.1)
const send = (frame: Float32Array): void => port.onmessage!({ data: frame })

beforeEach(() => {
  vi.useFakeTimers()
  stopTrack.mockClear()
  port = {}
  vi.stubGlobal('navigator', {
    mediaDevices: {
      enumerateDevices: async () => [],
      getUserMedia: async () => ({ getTracks: () => [{ stop: stopTrack }] }),
    },
  })
  vi.stubGlobal(
    'AudioContext',
    class {
      sampleRate = 16000
      audioWorklet = { addModule: async () => undefined }
      createMediaStreamSource = () => ({ connect: () => undefined })
      close = async () => undefined
    },
  )
  vi.stubGlobal(
    'AudioWorkletNode',
    class {
      port = port
      disconnect = () => undefined
    },
  )
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/** Starts a recorder and reports whether start() has resolved yet. */
async function open() {
  const recorder = new Recorder({ silenceAutoStop: false })
  const state = { started: false }
  void recorder.start().then(() => (state.started = true))
  await vi.advanceTimersByTimeAsync(0)
  return { recorder, state }
}

describe('Recorder warm-up', () => {
  it('starts on the first sound and leaves the silence before it out of the take', async () => {
    const { recorder, state } = await open()
    send(silence)
    await vi.advanceTimersByTimeAsync(2000)
    expect(state.started).toBe(false)
    send(sound)
    await vi.advanceTimersByTimeAsync(0)
    expect(state.started).toBe(true)
    send(silence)
    expect((await recorder.stop()).samples).toHaveLength(sound.length + silence.length)
  })

  it('starts after 4 s on a muted microphone and keeps what follows', async () => {
    const { recorder, state } = await open()
    await vi.advanceTimersByTimeAsync(3999)
    expect(state.started).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(state.started).toBe(true)
    send(silence)
    expect((await recorder.stop()).samples).toHaveLength(silence.length)
  })

  it('releases the microphone when stopped while still warming up', async () => {
    const { recorder, state } = await open()
    await recorder.stop()
    await vi.advanceTimersByTimeAsync(0)
    expect(state.started).toBe(true)
    expect(stopTrack).toHaveBeenCalled()
  })

  it('releases a microphone that opens after stop()', async () => {
    const recorder = new Recorder({ silenceAutoStop: false })
    const starting = recorder.start()
    await recorder.stop()
    await starting
    expect(stopTrack).toHaveBeenCalled()
  })
})
