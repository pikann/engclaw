import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PRACTICE_VOICES, type KokoroLocation } from '../shared/practice-voice'
import type { KokoroFiles } from './kokoro'
import { speechPool } from './voice-speech'

let cacheDir: string
beforeEach(() => (cacheDir = mkdtempSync(join(tmpdir(), 'voices-'))))
afterEach(() => rmSync(cacheDir, { recursive: true, force: true }))

const at = (voice: 'female' | 'male', modelDir = '/models/tts-ref/rev1'): KokoroLocation => ({
  modelDir,
  cacheDir,
  voice: PRACTICE_VOICES[voice].voice,
  speed: PRACTICE_VOICES[voice].speed,
  ...(voice === 'male' ? { voicePath: '/app/voices/male.bin' } : {}),
})

function setup() {
  const loaded: KokoroFiles[] = []
  const spoken: string[] = []
  const speechFor = speechPool(async (files) => {
    loaded.push(files)
    return {
      id: `${files.voice}-${files.speed}`,
      synthesize: async () => {
        spoken.push(files.voice)
        return Float32Array.of(files.voice === 'af_heart' ? 0.25 : 0.5)
      },
    }
  })
  return { speechFor, loaded, spoken }
}

describe('speechPool', () => {
  it('never uses the cached audio of one voice for the other, switching without a restart', async () => {
    const s = setup()
    const say = async (voice: 'female' | 'male') =>
      (await s.speechFor(at(voice))).speak('Hello there')
    expect((await say('female')).samples[0]).toBe(0.25)
    expect(await say('male')).toMatchObject({ cached: false, samples: Float32Array.of(0.5) })
    expect(await say('female')).toMatchObject({ cached: true, samples: Float32Array.of(0.25) })
    expect(await say('male')).toMatchObject({ cached: true, samples: Float32Array.of(0.5) })
    expect(s.loaded).toHaveLength(2)
  })

  it('loads the male voice from the pack shipped with the app, at its speed', async () => {
    const s = setup()
    await s.speechFor(at('male'))
    expect(s.loaded[0]).toMatchObject({
      dir: '/models/tts-ref/rev1',
      voice: PRACTICE_VOICES.male.voice,
      speed: PRACTICE_VOICES.male.speed,
      voicePath: '/app/voices/male.bin',
    })
  })

  it('loads again from a new model revision', async () => {
    const s = setup()
    await s.speechFor(at('female'))
    await s.speechFor(at('female', '/models/tts-ref/rev2'))
    expect(s.loaded.map((f) => f.dir)).toEqual(['/models/tts-ref/rev1', '/models/tts-ref/rev2'])
  })
})
