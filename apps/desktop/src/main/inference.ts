import {
  IPC,
  type InferenceErrorCode,
  type InferenceResult,
  type PronunciationResult,
  type IntonationResult,
  type ContourData,
  type PhonemizeResult,
  type SegmentProsody,
} from '@engclaw/ipc-contract'
import type { ModelManager } from '@engclaw/models'
import { DEFAULT_LANGUAGE, LANGUAGES, TARGET_SAMPLE_RATE, getLanguage } from '@engclaw/pronounce'
import { handle } from './ipc'
import type { VideoStore } from './store/videos'
import { transcriptIpa } from './transcript-ipa'
import { DEFAULT_VOICE, kokoroLocation, KOKORO_MODEL_ID, type VoiceChoice } from './tts'
import { RpcFailure, type UtilityClient } from './utility-client'
import { voiceTag } from '../shared/practice-voice'

/** Bump when the prosody heuristics or the pitch tracker change so stale cache rows are ignored. */
const PROSODY_VERSION = 3
const MIN_SAMPLES = Math.round(TARGET_SAMPLE_RATE * 0.2)

const fail = (code: InferenceErrorCode, message: string, modelId?: string) =>
  ({ ok: false, code, message, ...(modelId ? { modelId } : {}) }) as const

/** Folder of an installed catalog model, or null. */
export async function installed(models: ModelManager, id: string): Promise<string | null> {
  const m = (await models.list()).find((x) => x.id === id)
  return m?.state === 'ready' && m.path ? m.path : null
}

/** Model files shipped with the app, not downloaded. */
export interface BundledModels {
  /** The speech detector. */
  vad: string
  /** The pitch tracker. */
  pitch: string
}

/**
 * The OpenPronounce endpoints (`/pronunciation`, `/speech2text`, `/phonemes`, `/languages`) as
 * contract channels, forwarded to the inference service in the utility process.
 */
export function registerInferenceHandlers(
  client: UtilityClient,
  models: ModelManager,
  videos: VideoStore,
  learningLanguage: () => string = () => DEFAULT_LANGUAGE,
  bundled: BundledModels = { vad: '', pitch: '' },
  voice: VoiceChoice = DEFAULT_VOICE,
): void {
  const active = new Map<string, number>()

  async function run<T>(
    event: Electron.IpcMainInvokeEvent,
    requestId: string | null,
    method: 'analyze' | 'transcribe' | 'phonemize' | 'intonation' | 'prosody' | 'vad',
    params: Record<string, unknown>,
  ): Promise<InferenceResult<T>> {
    try {
      const { id, result } = client.call<T>(method, params, {
        onProgress: (stage) => {
          if (requestId && !event.sender.isDestroyed())
            event.sender.send(IPC.inferenceProgress, { requestId, stage })
        },
      })
      if (requestId) active.set(requestId, id)
      try {
        return { ok: true, value: await result }
      } finally {
        if (requestId) active.delete(requestId)
      }
    } catch (e) {
      console.error(`[inference:${method}]`, e)
      if (e instanceof RpcFailure) return fail(e.code, e.message, e.modelId)
      return fail('FAILED', e instanceof Error ? e.message : String(e))
    }
  }

  /** Model folders a request needs, or the first missing model as a MODEL_MISSING result. */
  async function needs(
    language: string | undefined,
    use: { voice?: boolean; phone?: boolean; speech?: boolean },
  ) {
    const lang = getLanguage(language ?? learningLanguage())
    if (!lang) return { error: fail('UNSUPPORTED_LANGUAGE', `unsupported language: ${language}`) }
    // Mandarin is scored from its transcript alone.
    const withPhone = !!use.phone && lang.code !== 'zh'
    const withVoice = !!use.voice && lang.code !== 'zh'
    const withSpeech = !!use.speech || lang.code === 'zh'
    const phone = withPhone ? await installed(models, lang.phoneModelId) : null
    const asr = withSpeech ? await installed(models, lang.asrModelId) : null
    const kokoro = withVoice ? await kokoroLocation(models, voice) : null
    const missing = [
      withPhone && !phone && lang.phoneModelId,
      withSpeech && !asr && lang.asrModelId,
      withVoice && !kokoro && KOKORO_MODEL_ID,
    ].find(Boolean)
    if (missing) return { error: fail('MODEL_MISSING', `model not installed: ${missing}`, missing) }
    return {
      lang,
      params: {
        models: { phone: phone ?? undefined, asr: asr ?? undefined, ...bundled },
        kokoro,
        language: lang.code,
      },
    }
  }

  handle(IPC.inferenceAnalyze, async ({ requestId, audio, text, language, soundScores }, event) => {
    if (audio.length < MIN_SAMPLES) return fail('INVALID_INPUT', 'the recording is too short')
    const n = await needs(language, { voice: true, phone: true, speech: true })
    if (n.error) return n.error
    const out = await run<PronunciationResult>(event, requestId, 'analyze', {
      ...n.params,
      audio,
      text,
      soundScores,
    })
    const used = n.params.kokoro
    return out.ok && used ? { ok: true, value: { ...out.value, voice: voiceTag(used) } } : out
  })
  handle(IPC.inferenceTranscribe, async ({ requestId, audio, language }, event) => {
    if (audio.length < MIN_SAMPLES) return fail('INVALID_INPUT', 'the recording is too short')
    const n = await needs(language, { speech: true })
    if (n.error) return n.error
    return run(event, requestId, 'transcribe', { ...n.params, audio })
  })
  handle(IPC.inferenceIntonation, async ({ requestId, audio, reference, cacheKey }, event) => {
    if (audio.length < MIN_SAMPLES) return fail('INVALID_INPUT', 'the recording is too short')
    let ref: { audio: Float32Array } | { contour: ContourData }
    if ('audio' in reference) ref = reference
    else {
      const cached = cacheKey && videos.getContour(cacheKey.videoId, cacheKey.start, cacheKey.end)
      if (!cached) return fail('INVALID_INPUT', 'no cached reference contour')
      ref = { contour: cached }
    }
    const out = await run<{ result: IntonationResult; referenceContour: ContourData }>(
      event,
      requestId,
      'intonation',
      { audio, reference: ref, modelPath: bundled.pitch },
    )
    if (!out.ok) return out
    if ('audio' in ref && cacheKey)
      videos.putContour(cacheKey.videoId, cacheKey.start, cacheKey.end, out.value.referenceContour)
    return { ok: true, value: out.value.result }
  })
  handle(
    IPC.youtubeProsody,
    async (
      { videoId, start, end, text, audio, cachedOnly, language = learningLanguage() },
      event,
    ) => {
      if ((language ?? learningLanguage()) === 'zh') return { ok: true, value: null } as const
      const cached = videos.getProsody(videoId, start, end, text, PROSODY_VERSION)
      if (cached) return { ok: true, value: cached } as const
      if (cachedOnly || !audio) return { ok: true, value: null } as const
      if (audio.length < MIN_SAMPLES) return fail('INVALID_INPUT', 'the segment audio is too short')
      const n = await needs(language, { phone: true })
      if (n.error) return n.error
      const out = await run<SegmentProsody>(event, null, 'prosody', { ...n.params, audio, text })
      if (out.ok) videos.putProsody(videoId, start, end, text, PROSODY_VERSION, out.value)
      return out
    },
  )
  handle(
    IPC.contoursHas,
    ({ videoId, start, end }) => videos.getContour(videoId, start, end) !== null,
  )
  handle(IPC.inferencePhonemize, ({ text, language = learningLanguage() }, event) => {
    if (!getLanguage(language))
      return fail('UNSUPPORTED_LANGUAGE', `unsupported language: ${language}`)
    return run(event, null, 'phonemize', { text, language: language ?? DEFAULT_LANGUAGE })
  })
  handle(IPC.youtubeIpa, ({ videoId, texts, cachedOnly, language = learningLanguage() }, event) =>
    transcriptIpa(
      videos,
      (text) => run<PhonemizeResult>(event, null, 'phonemize', { text, language }),
      videoId,
      texts,
      cachedOnly,
      language,
    ),
  )
  handle(IPC.inferenceLanguages, () =>
    Object.values(LANGUAGES).map(({ code, name, experimental }) => ({ code, name, experimental })),
  )
  handle(IPC.inferenceVad, ({ frames, state }, event) =>
    run(event, null, 'vad', { frames, state, modelPath: bundled.vad }),
  )
  handle(IPC.inferenceCancel, ({ requestId }) => {
    const id = active.get(requestId)
    if (id !== undefined) client.cancel(id)
    return null
  })
}
