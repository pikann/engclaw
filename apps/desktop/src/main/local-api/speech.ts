// What the Local API serves from Engclaw's on-device speech models.
import { existsSync } from 'node:fs'
import { TARGET_SAMPLE_RATE, getLanguage } from '@engclaw/pronounce'
import { SOUND_MISS_CONFIDENCE, checkSound } from '@engclaw/game'
import type { PronunciationResult } from '@engclaw/ipc-contract'
import type { ModelManager } from '@engclaw/models'
import { speakingAs } from '../../shared/character-voices'
import { installed, type BundledModels } from '../inference'
import { kokoroLocation, KOKORO_MODEL_ID, type VoiceChoice } from '../tts'
import { RpcFailure, type UtilityClient } from '../utility-client'
import { LocalApiError, type LocalApiBackend } from './server'

const MIN_SAMPLES = Math.round(TARGET_SAMPLE_RATE * 0.2)

export interface SpeechDeps {
  client: UtilityClient
  models: ModelManager
  learningLanguage: () => string
  bundled: BundledModels
  voice: VoiceChoice
}

type Speech = Pick<LocalApiBackend, 'transcribe' | 'score' | 'phonemize' | 'speak'> & {
  models(): Promise<{ transcribe: boolean; score: boolean; speak: boolean }>
  requireTranscription(): Promise<void>
}

const missing = (id: string): LocalApiError =>
  new LocalApiError(409, 'MODEL_MISSING', 'download the speech models in Engclaw first', id)

/**
 * The sounds that came out as another one, for showing how to make them. Read from the reports
 * `checkSound` judges by, so the two never disagree. A word too close to flag is listed only for
 * the sound asked about.
 */
function mistakesIn({ differences }: PronunciationResult, sound?: string) {
  const { errors, phone_reports, expected_words } = differences
  const flagged = new Map(errors.map((e) => [e.position, e]))
  const words = phone_reports
    ? phone_reports.map((phones, position) => ({
        position,
        word: expected_words?.[position] ?? flagged.get(position)?.word ?? '',
        phones,
      }))
    : errors
  return words.flatMap(({ position, word, phones }) =>
    phones
      .filter(
        (p) =>
          !('said' in p && p.said) &&
          p.heard !== p.expected &&
          p.confidence > SOUND_MISS_CONFIDENCE &&
          (flagged.has(position) || p.expected === sound),
      )
      .map(({ expected, heard }) => ({ position, word, expected, heard })),
  )
}

export function localSpeech({
  client,
  models,
  learningLanguage,
  bundled,
  voice,
}: SpeechDeps): Speech {
  const language = () => getLanguage(learningLanguage())!

  async function asrDir(): Promise<string> {
    const id = language().asrModelId
    const dir = await installed(models, id)
    if (!dir) throw missing(id)
    return dir
  }

  /** Mandarin speaks with the system's voice and is scored from its transcript alone. */
  async function kokoro() {
    if (language().code === 'zh') return null
    const location = await kokoroLocation(models, voice)
    if (!location) throw missing(KOKORO_MODEL_ID)
    return location
  }

  async function call<T>(
    method: 'analyze' | 'transcribe' | 'phonemize' | 'speak',
    params: object,
  ): Promise<T> {
    try {
      return await client.call<T>(method, params as Record<string, unknown>).result
    } catch (e) {
      if (e instanceof RpcFailure && e.code === 'MODEL_MISSING') throw missing(e.modelId ?? '')
      throw e
    }
  }

  const long = (audio: Float32Array): Float32Array => {
    if (audio.length < MIN_SAMPLES)
      throw new LocalApiError(422, 'TOO_SHORT', 'the recording is too short')
    return audio
  }

  return {
    async models() {
      const ok = (p: Promise<unknown>) =>
        p.then(
          () => true,
          () => false,
        )
      const lang = language()
      const phone = lang.code === 'zh' || Boolean(await installed(models, lang.phoneModelId))
      const transcribe = await ok(asrDir())
      const speak = await ok(kokoro())
      return { transcribe, speak, score: transcribe && speak && phone }
    },

    async requireTranscription() {
      await asrDir()
    },

    async transcribe(audio) {
      const samples = long(audio)
      const result = await call<{ text: string }>('transcribe', {
        audio: samples,
        language: language().code,
        models: { asr: await asrDir(), ...bundled },
      })
      return result.text
    },

    async score(audio, text, sound) {
      const lang = language()
      const samples = long(audio)
      const phone = lang.code === 'zh' ? null : await installed(models, lang.phoneModelId)
      if (lang.code !== 'zh' && !phone) throw missing(lang.phoneModelId)
      const result = await call<PronunciationResult>('analyze', {
        audio: samples,
        text,
        language: lang.code,
        kokoro: await kokoro(),
        models: { phone: phone ?? undefined, asr: await asrDir(), ...bundled },
        // Judging one sound needs a score for every expected one, not only the flagged ones.
        ...(sound ? { soundScores: true } : {}),
      })
      return {
        ...(sound ? { sound: checkSound(result, sound) } : {}),
        score: result.score,
        heard: result.transcribe,
        wordsWithErrors: result.differences.words_with_errors,
        mistakes: mistakesIn(result, sound),
      }
    },

    async phonemize(text) {
      const { words } = await call<{ words: { word: string; phones: string[] }[] }>('phonemize', {
        text,
        language: language().code,
      })
      return { words }
    },

    async speak(text, as) {
      const own = await kokoro()
      return call<{ samples: Float32Array; sampleRate: number }>('speak', {
        text,
        language: language().code,
        kokoro: own && speakingAs(own, as, voice.bundledVoices, existsSync),
        // On macOS the system voice reads Mandarin, as it does for the app's own speech.
        nativeText: language().code === 'zh' && process.platform === 'darwin' ? text : undefined,
      })
    },
  }
}
