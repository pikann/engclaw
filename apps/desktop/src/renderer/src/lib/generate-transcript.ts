import type { EngclawApi, LearningLanguage, TranscriptCue } from '@engclaw/ipc-contract'

export class TranscriptGenerationError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message)
  }
}

/** Seconds of audio per request when the recognizer says where each stretch of speech is. */
const TIMED_WINDOW = 60
/** Seconds per line for a recognizer that only returns text (Mandarin). */
const PLAIN_WINDOW = 20
/** Speech ending this close to a window's end may go on after it. */
const EDGE = 0.5

/** Bounded audio windows keep IPC, decoding and inference memory independent of video length. */
export async function generateTranscript({
  api,
  decode,
  videoId,
  duration,
  language,
  current,
  progress,
  onRequest,
}: {
  api: Pick<EngclawApi, 'youtube' | 'inference'>
  decode: (bytes: Uint8Array, offset: number, start: number, end: number) => Promise<Float32Array>
  videoId: string
  duration: number
  language: LearningLanguage
  current: () => boolean
  progress: (seconds: number) => void
  onRequest: (id: string) => void
}): Promise<TranscriptCue[] | null> {
  const cues: TranscriptCue[] = []
  const window = language === 'en' ? TIMED_WINDOW : PLAIN_WINDOW
  let start = 0
  while (start < duration) {
    if (!current()) return null
    const end = Math.min(start + window, duration)
    let next = end
    const range = await api.youtube.audioRange({ videoId, start, end })
    if (!current()) return null
    if (!range.ok) throw new TranscriptGenerationError(range.code, range.message)
    const audio = await decode(range.value.bytes, range.value.offsetSec, start, end)
    if (!current()) return null
    if (audio.length >= 3200) {
      const requestId = crypto.randomUUID()
      onRequest(requestId)
      const result = await api.inference.transcribe({ requestId, audio, language })
      if (!current()) return null
      if (!result.ok) throw new TranscriptGenerationError(result.code, result.message)
      const { segments, text } = result.value
      if (segments) {
        const heard = [...segments]
        const last = heard.at(-1)
        // Speech cut off by the window is read again from where it began.
        if (last && end < duration && last.end >= end - start - EDGE && last.start > EDGE) {
          heard.pop()
          next = start + last.start
        }
        for (const s of heard)
          cues.push({ start: start + s.start, dur: s.end - s.start, text: s.text })
      } else if (text.trim()) cues.push({ start, dur: end - start, text: text.trim() })
    }
    progress(next)
    start = next
  }
  if (!cues.length) throw new TranscriptGenerationError('NO_SPEECH', 'No speech was recognized')
  if (!current()) return null
  await api.youtube.saveGeneratedTranscript({ videoId, language, cues })
  return current() ? cues : null
}
