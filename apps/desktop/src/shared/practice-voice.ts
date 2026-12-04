import type { PracticeVoice } from '@engclaw/ipc-contract'

/** One Kokoro voice as the app uses it. */
export interface KokoroVoice {
  /** Voice pack name. */
  voice: string
  /** Kokoro speed; chosen so that both practice voices speak at about the same pace. */
  speed: number
}

/**
 * The English practice voices (ENGC-236). `female` is today's reference and must stay as it is, so
 * its scores and cached audio do not change.
 */
export const PRACTICE_VOICES: Record<PracticeVoice, KokoroVoice & { bundled: boolean }> = {
  female: { voice: 'af_heart', speed: 1, bundled: false },
  /** Its pack ships with the app, so nobody downloads the reference model again (ENGC-237). */
  male: { voice: 'am_michael', speed: 1.16, bundled: true },
}

/** Where the reference-voice model, its audio cache and the chosen voice are. */
export interface KokoroLocation extends KokoroVoice {
  modelDir: string
  cacheDir: string
  /** The voice pack, when it is not one of the model's own files. */
  voicePath?: string
}

/** How a voice is recorded with a result and told apart in caches. */
export const voiceTag = ({ voice, speed }: KokoroVoice): string =>
  speed === 1 ? voice : `${voice}@${speed}`
