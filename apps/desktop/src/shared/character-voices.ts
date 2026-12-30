import { join } from 'node:path'
import { PRACTICE_VOICES, type KokoroLocation } from './practice-voice'

/**
 * The English voices an app on the Local API may ask for, so that each of its characters can sound
 * like themselves (ENGC-378). `af_heart` comes with the reference voice model; the packs of the
 * others ship with the app (scripts/voice/packs.json).
 */
export const CHARACTER_VOICES = [
  'af_alloy',
  'af_aoede',
  'af_bella',
  'af_heart',
  'af_kore',
  'af_nicole',
  'af_nova',
  'af_sarah',
  'af_sky',
  'am_echo',
  'am_eric',
  'am_fenrir',
  'am_liam',
  'am_michael',
  'am_onyx',
  'am_puck',
  'bf_emma',
  'bf_isabella',
  'bm_fable',
  'bm_george',
  'bm_lewis',
] as const

/** How a caller wants a sentence said. */
export interface SpeakAs {
  /** A voice above, or `female` or `male` for a practice voice. Others mean the learner's own. */
  voice?: string
  /** 1 is the voice's own pace. */
  speed?: number
}

/**
 * Where to speak from for a caller's choice: `chosen` is the learner's practice voice, which stands
 * in for a voice that is unknown or whose pack is missing.
 */
export function speakingAs(
  chosen: KokoroLocation,
  { voice, speed }: SpeakAs,
  bundledVoices: string,
  exists: (path: string) => boolean,
): KokoroLocation {
  let at = chosen
  const { modelDir, cacheDir } = chosen
  if (voice === 'female' || voice === 'male') {
    const { bundled, ...practice } = PRACTICE_VOICES[voice]
    const voicePath = join(bundledVoices, `${practice.voice}.bin`)
    if (!bundled || exists(voicePath))
      at = { modelDir, cacheDir, ...practice, ...(bundled ? { voicePath } : {}) }
  } else if ((CHARACTER_VOICES as readonly string[]).includes(voice ?? '')) {
    // The model has `af_heart` itself.
    const voicePath =
      voice === PRACTICE_VOICES.female.voice ? null : join(bundledVoices, `${voice}.bin`)
    if (!voicePath || exists(voicePath))
      at = { modelDir, cacheDir, voice: voice!, speed: 1, ...(voicePath ? { voicePath } : {}) }
  }
  // Rounded, so that near-equal speeds share a loaded voice and its cached audio.
  return speed === undefined ? at : { ...at, speed: Math.round(at.speed * speed * 100) / 100 }
}
