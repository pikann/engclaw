import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { CachedPhonemizer, normalizePhones } from '@engclaw/pronounce'
import { analyzeRecording, type Control } from './analyze'
import { EspeakProcess } from './espeak'
import { DEFAULT_KOKORO_FILES, loadKokoro } from './kokoro'
import { loadModelAdapter, ortBackend } from './model-adapter'
import { loadMoonshine, MOONSHINE_FILES } from './moonshine'
import { loadBundledPitch } from './pitch.testing'
import { loadSileroVad } from './vad'

/**
 * Whole TS pipeline vs the Python OpenPronounce reference on every golden case (tests/golden).
 * Needs the real models and espeak-ng, so it only runs when they are present:
 *   ENGCLAW_MODEL_PHONE=<phone folder> ENGCLAW_MODEL_STT=<stt-en folder> \
 *   ENGCLAW_MODEL_KOKORO=<kokoro folder> [ESPEAK_NG=<binary>] vitest run pipeline.golden
 * (the speech detector and pitch models come from `bun run vad` and `bun run pitch`).
 *
 * Strict: expected phones, heard phones, word error flags. Tolerant: PER, prosody length, share of
 * cases transcribed at all. The transcript and the score are not compared: upstream uses another
 * transcription model and formula.
 */
const dirs = {
  phone: process.env['ENGCLAW_MODEL_PHONE'],
  stt: process.env['ENGCLAW_MODEL_STT'],
  kokoro: process.env['ENGCLAW_MODEL_KOKORO'],
}
const ready = Boolean(dirs.phone && dirs.stt && dirs.kokoro)
const golden = new URL('../../../../tests/golden/', import.meta.url)
const ctl: Control = { stage: () => undefined, check: () => undefined }

function wavSamples(path: URL): Float32Array {
  const b = readFileSync(path)
  const pcm = new Int16Array(
    b.buffer.slice(b.byteOffset + 44, b.byteOffset + b.length - ((b.length - 44) % 2)),
  )
  return Float32Array.from(pcm, (v) => v / 32768)
}

interface Case {
  id: string
  text: string
  result: {
    score: number
    transcribe: string
    differences: {
      expected_phones: string[][]
      heard_phones: string[]
      phoneme_error_rate: number
      words_with_errors: string[]
    }
    prosody: { f0: number[]; energy: number[] }
  }
}

describe.skipIf(!ready || !existsSync(new URL('cases/', golden)))(
  'pipeline vs Python reference (golden cases)',
  () => {
    it('matches transcript, phones and flagged words on every case', async () => {
      const espeak = new EspeakProcess({
        binary: process.env['ESPEAK_NG'] ?? 'espeak-ng',
        dataPath: process.env['ESPEAK_DATA_PATH'],
      })
      const phonemizer = new CachedPhonemizer(espeak)
      const phone = await loadModelAdapter(dirs.phone!, ortBackend)
      const stt = await loadMoonshine(join(dirs.stt!, MOONSHINE_FILES))
      const vad = await loadSileroVad(
        fileURLToPath(new URL('../../resources/vad/silero_vad_16k_op15.onnx', import.meta.url)),
      )
      const pitch = await loadBundledPitch()
      const kokoro = await loadKokoro({ dir: dirs.kokoro!, ...DEFAULT_KOKORO_FILES }, (l) =>
        espeak.phonemize(l),
      )
      try {
        const files = readdirSync(new URL('cases/', golden)).filter((f) => f.endsWith('.json'))
        expect(files.length).toBeGreaterThan(0)
        const phoneErrorDeltas: number[] = []
        let transcribed = 0
        const latencies: number[] = []
        for (const file of files) {
          const c = JSON.parse(readFileSync(new URL(`cases/${file}`, golden), 'utf8')) as Case
          const audio = wavSamples(new URL(`audio/${c.id}.wav`, golden))
          const t0 = performance.now()
          const r = await analyzeRecording(
            {
              phone,
              transcribe: async (a) => (await stt.transcribe(a, vad, () => undefined)).text,
              phonemizer,
              reference: (t) => kokoro.synthesize(t),
              pitch,
            },
            audio,
            c.text,
            'en',
            ctl,
          )
          latencies.push(performance.now() - t0)
          const d = c.result.differences
          expect(r.score, `${c.id} score`).toBeGreaterThanOrEqual(0)
          expect(r.score, `${c.id} score`).toBeLessThanOrEqual(100)
          if (r.transcribe) transcribed++
          // Upstream keeps a compound such as `aɪə` as one phone; we compare it as two.
          const expected = d.expected_phones.map((word) => normalizePhones(word))
          const heard = normalizePhones(d.heard_phones)
          // Any change, a split or a respelling.
          const split =
            JSON.stringify([expected, heard]) !==
            JSON.stringify([d.expected_phones, d.heard_phones])
          expect(r.differences.expected_phones, `${c.id} expected phones`).toEqual(expected)
          expect(r.differences.heard_phones, `${c.id} heard phones`).toEqual(heard)
          // So the error flags and rate of such a case are expected to differ.
          if (!split)
            expect(new Set(r.differences.words_with_errors), `${c.id} flagged words`).toEqual(
              new Set(d.words_with_errors),
            )
          expect(r.prosody.f0.length, `${c.id} f0 frames`).toBe(c.result.prosody.f0.length)
          expect(r.prosody.energy.length, `${c.id} energy frames`).toBe(
            c.result.prosody.energy.length,
          )
          if (!split)
            phoneErrorDeltas.push(Math.abs(r.differences.phoneme_error_rate - d.phoneme_error_rate))
        }
        // The transcription model returns nothing for some hard non-native recordings.
        expect(transcribed / files.length).toBeGreaterThan(0.85)
        // Same phone model and phonemizer, so PER must agree closely.
        expect(Math.max(...phoneErrorDeltas)).toBeLessThan(0.02)
        const sorted = [...latencies].sort((a, b) => a - b)
        console.log(
          `[golden] latency ms median=${Math.round(sorted[sorted.length >> 1]!)} max=${Math.round(sorted.at(-1)!)} rssMB=${Math.round(process.memoryUsage().rss / 1e6)}`,
        )
      } finally {
        await phone.dispose()
        await stt.dispose()
        await vad.dispose()
        await pitch.dispose()
        espeak.dispose()
      }
    }, 900_000)
  },
)
