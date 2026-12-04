import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_KOKORO_FILES,
  KokoroSynthesizer,
  loadKokoro,
  readKokoroAssets,
  type KokoroRun,
} from './kokoro'
import { createSession } from './sessions'

vi.mock('./sessions', () => ({
  createSession: vi.fn(async () => ({ ort: {}, session: {} })),
}))

const vocab = { a: 1, b: 2, ' ': 3, ˈ: 4 }

function setup(overrides: Partial<{ ids: string[] }> = {}) {
  const runs: { tokens: number[]; styleFirst: number }[] = []
  const run: KokoroRun = async (tokens, style) => {
    runs.push({ tokens, styleFirst: style[0]! })
    // 24 kHz: 0.1 s of silence, 2400 samples of signal, 0.1 s silence.
    const out = new Float32Array(24000 * 0.1 * 2 + 2400)
    out.fill(0.5, 2400, 4800)
    return out
  }
  const voice = new Float32Array(510 * 256)
  for (let r = 0; r < 510; r++) voice.fill(r, r * 256, (r + 1) * 256)
  const lines: string[][] = []
  const synth = new KokoroSynthesizer({
    id: 't',
    run,
    vocab,
    voice,
    ipa: async (l) => (lines.push(l), (overrides.ids ?? l.map(() => 'ˈa_b a')).slice(0, l.length)),
  })
  return { synth, runs, lines }
}

describe('KokoroSynthesizer', () => {
  it('synthesizes each practice word separately with time to repeat', async () => {
    const { synth, lines, runs } = setup()
    const audio = await synth.synthesize('pen pin pan', true)
    expect(lines).toEqual([['pen', 'pin', 'pan']])
    expect(runs).toHaveLength(3)
    expect(audio.length).toBeGreaterThan(2 * 0.65 * 16000)
  })

  it('runs one chunk per sentence with pad tokens and the style row for its length', async () => {
    const { synth, runs, lines } = setup()
    const out = await synth.synthesize('Hello there. Bye now!')
    expect(lines[0]).toEqual(['Hello there', 'Bye now'])
    expect(runs).toHaveLength(2)
    expect(runs[0]!.tokens).toEqual([0, 4, 1, 2, 3, 1, 0])
    expect(runs[0]!.styleFirst).toBe(5)
    expect(out.length).toBeGreaterThan(0)
  })

  it('trims silence (keeping a small margin) and resamples 24 kHz to 16 kHz', async () => {
    const { synth } = setup()
    const out = await synth.synthesize('Hello')
    // 2400 samples of signal + 2*1200 margin = 4800 @24k -> 3200 @16k
    expect(out.length).toBe(3200)
  })

  it('splits sentences over the token limit across calls', async () => {
    const { synth, runs } = setup({ ids: ['a'.repeat(600)] })
    await synth.synthesize('One long sentence')
    expect(runs.map((r) => r.tokens.length - 2)).toEqual([510, 90])
  })

  it('rejects text with nothing to say', async () => {
    await expect(setup().synth.synthesize('...')).rejects.toThrow('nothing to say')
  })
})

describe('readKokoroAssets', () => {
  it('reads the vocab from tokenizer.json and the voice pack from voices/<voice>.bin', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kokoro-'))
    try {
      mkdirSync(join(dir, 'voices'))
      writeFileSync(
        join(dir, 'tokenizer.json'),
        JSON.stringify({ model: { vocab: { a: 1, ' ': 2 } } }),
      )
      const pack = Float32Array.from([1, 2, 3, 4])
      writeFileSync(join(dir, 'voices', 'af_heart.bin'), Buffer.from(pack.buffer))
      const a = readKokoroAssets({ dir, ...DEFAULT_KOKORO_FILES })
      expect(a.vocab).toEqual({ a: 1, ' ': 2 })
      expect([...a.voice]).toEqual([1, 2, 3, 4])
      expect(a.modelPath).toBe(join(dir, 'onnx', 'model_quantized.onnx'))
    } finally {
      rmSync(dir, { recursive: true })
    }
  })

  it('names the missing voice', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kokoro-'))
    try {
      writeFileSync(join(dir, 'tokenizer.json'), JSON.stringify({ model: { vocab: {} } }))
      expect(() => readKokoroAssets({ dir, ...DEFAULT_KOKORO_FILES })).toThrow(/af_heart/)
    } finally {
      rmSync(dir, { recursive: true })
    }
  })
})

describe('loadKokoro', () => {
  const install = () => {
    const dir = join(mkdtempSync(join(tmpdir(), 'kokoro-')), 'tts-ref', 'rev1')
    mkdirSync(join(dir, 'voices'), { recursive: true })
    writeFileSync(join(dir, 'tokenizer.json'), JSON.stringify({ model: { vocab: { a: 1 } } }))
    writeFileSync(join(dir, 'voices', 'af_heart.bin'), Buffer.from(Float32Array.of(1).buffer))
    return dir
  }

  it('runs the 8-bit voice on the CPU', async () => {
    const dir = install()
    try {
      await loadKokoro({ dir, ...DEFAULT_KOKORO_FILES }, async (l) => l)
      expect(createSession).toHaveBeenLastCalledWith(join(dir, 'onnx', 'model_quantized.onnx'), [
        'cpu',
      ])
    } finally {
      rmSync(join(dir, '..', '..'), { recursive: true })
    }
  })

  it('keys the audio cache by the model file as well as the revision and voice', async () => {
    const dir = install()
    try {
      const synth = await loadKokoro({ dir, ...DEFAULT_KOKORO_FILES }, async (l) => l)
      expect(synth.id).toBe('tts-ref-rev1-af_heart-model_quantized')
    } finally {
      rmSync(join(dir, '..', '..'), { recursive: true })
    }
  })

  it('keys the audio cache by a speed other than 1, and reads a pack from outside the model', async () => {
    const dir = install()
    try {
      const voicePath = join(dir, 'shipped.bin')
      writeFileSync(voicePath, Buffer.from(Float32Array.of(2).buffer))
      const synth = await loadKokoro(
        { dir, ...DEFAULT_KOKORO_FILES, voice: 'am_test', speed: 1.16, voicePath },
        async (l) => l,
      )
      expect(synth.id).toBe('tts-ref-rev1-am_test-model_quantized-x1.16')
    } finally {
      rmSync(join(dir, '..', '..'), { recursive: true })
    }
  })
})
