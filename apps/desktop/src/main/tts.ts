import { app } from 'electron'
import { join } from 'node:path'
import { IPC, type PracticeVoice, type SpeakResponse } from '@engclaw/ipc-contract'
import type { ModelManager } from '@engclaw/models'
import { TTS_MODEL_ID } from '@engclaw/pronounce'
import { handle } from './ipc'
import type { ChineseDictionary } from './chinese-dictionary'
import type { UtilityClient } from './utility-client'
import { PRACTICE_VOICES, type KokoroLocation } from '../shared/practice-voice'

/** Catalog id of the Kokoro reference-voice model. */
export const KOKORO_MODEL_ID = TTS_MODEL_ID

/** The chosen practice voice, and the folder of the voice packs shipped with the app. */
export interface VoiceChoice {
  voice: () => PracticeVoice
  bundledVoices: string
}

export const DEFAULT_VOICE: VoiceChoice = { voice: () => 'female', bundledVoices: '' }

/**
 * Where the reference-voice model, its audio cache and the chosen voice are, or null if the model
 * is not installed. Playback and scoring both ask here, so they always use the same voice.
 */
export async function kokoroLocation(
  models: ModelManager,
  choice: VoiceChoice = DEFAULT_VOICE,
): Promise<KokoroLocation | null> {
  const model = (await models.list()).find((m) => m.id === KOKORO_MODEL_ID)
  if (!model || model.state !== 'ready' || !model.path) return null
  const { voice, speed, bundled } = PRACTICE_VOICES[choice.voice()]
  return {
    modelDir: model.path,
    cacheDir: join(app.getPath('userData'), 'tts-cache'),
    voice,
    speed,
    ...(bundled ? { voicePath: join(choice.bundledVoices, `${voice}.bin`) } : {}),
  }
}

interface Spoke {
  samples: Float32Array
  sampleRate: number
  pinyinFallback?: true
  cached: boolean
}

/** `tts:speak` -> utility process (Kokoro + disk cache under userData/tts-cache). */
export function registerTtsHandlers(
  client: UtilityClient,
  models: ModelManager,
  learningLanguage: () => string = () => 'en',
  dictionary?: ChineseDictionary,
  choice: VoiceChoice = DEFAULT_VOICE,
): void {
  handle(
    IPC.ttsSpeak,
    async ({
      text,
      language = learningLanguage(),
      pinyin,
      segmented,
      ipa,
      ipaExample,
    }): Promise<SpeakResponse> => {
      const started = performance.now()
      const needsKokoro = language === 'en' && !ipa && !ipaExample
      const kokoro = needsKokoro ? await kokoroLocation(models, choice) : null
      if (needsKokoro && !kokoro)
        return {
          ok: false,
          code: 'MODEL_MISSING',
          message: 'The reference voice model is not downloaded.',
        }
      try {
        const nativeText =
          language === 'zh' && process.platform === 'darwin'
            ? pinyin
              ? dictionary?.speechText(text, segmented)
              : text
            : undefined
        const r = await client.call<Spoke>('speak', {
          text,
          kokoro,
          language,
          pinyin,
          nativeText,
          ipa,
          ipaExample,
          segmented,
        }).result
        const ms = Math.round(performance.now() - started)
        console.info(`[tts] speak cached=${r.cached} ${ms}ms (${text.length} chars)`)
        return { ok: true, ...r, ms }
      } catch (e) {
        return { ok: false, code: 'FAILED', message: e instanceof Error ? e.message : String(e) }
      }
    },
  )
}
