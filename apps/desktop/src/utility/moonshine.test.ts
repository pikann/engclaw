import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { VAD_FRAME } from '@engclaw/pronounce'
import { detokenize, loadMoonshine, parseTokenizer } from './moonshine'
import type { createSession } from './sessions'

/** One tokenizer entry: the byte length, then the bytes. */
const entry = (text: string) =>
  Buffer.concat([Buffer.from([Buffer.byteLength(text)]), Buffer.from(text)])
const TOKENS = ['<s>', '</s>', '▁Hello', ',', '▁world']

/** The six graphs, answering with the shapes the engine reads; the decoder says `script`. */
function graphs(script: number[][]) {
  const calls = { audio: [] as number[], released: [] as string[] }
  let segment = -1
  let step = 0
  class Tensor {
    constructor(
      readonly type: string,
      readonly data: unknown,
      readonly dims: number[],
    ) {}
  }
  const float = (n: number) => new Tensor('float32', new Float32Array(n), [n])
  const make = vi.fn(async (path: string, providers?: string[]) => {
    const name = basename(path, '.ort')
    const session = {
      async run(feeds: Record<string, Tensor>) {
        if (name === 'frontend.weights') return { weight: float(1) }
        if (name === 'frontend.model') {
          calls.audio.push(feeds['audio_chunk']!.dims[1]!)
          return { features: float(4), sample_len_out: float(1) }
        }
        if (name === 'encoder') return { encoded: float(4) }
        if (name === 'adapter') return { memory: float(4) }
        if (name === 'cross_kv') {
          segment++
          step = 0
          return { k_cross: float(1), v_cross: float(1) }
        }
        const logits = new Float32Array(TOKENS.length)
        const said = script[segment] ?? []
        // An endless script repeats its last token, as a looping model does.
        logits[said[Math.min(step++, said.length - 1)] ?? 1] = 1
        return {
          logits: new Tensor('float32', logits, [1]),
          out_k_self: float(0),
          out_v_self: float(0),
        }
      },
      release: async () => void calls.released.push(name),
    }
    return { ort: { Tensor }, session, providers }
  })
  return { make: make as unknown as typeof createSession, spy: make, calls }
}

let dir: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'moonshine-'))
  writeFileSync(
    join(dir, 'streaming_config.json'),
    JSON.stringify({
      encoder_dim: 4,
      decoder_dim: 4,
      depth: 1,
      nheads: 1,
      head_dim: 4,
      vocab_size: TOKENS.length,
      bos_id: 0,
      eos_id: 1,
      total_lookahead: 1,
      frontend_state_shapes: { sample_len: [1] },
    }),
  )
  writeFileSync(join(dir, 'tokenizer.bin'), Buffer.concat(TOKENS.map(entry)))
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

/** A detector that hears speech in the given seconds of the clip. */
const detector = (...spans: [number, number][]) => ({
  probabilities: async (audio: Float32Array) =>
    Array.from({ length: Math.ceil(audio.length / VAD_FRAME) }, (_, i) => {
      const t = (i * VAD_FRAME) / 16000
      return spans.some(([a, b]) => t >= a && t < b) ? 0.9 : 0.01
    }),
})
const seconds = (s: number) => new Float32Array(s * 16000)

describe('tokenizer', () => {
  it('reads length-prefixed entries, two bytes for long ones, and drops special tokens', () => {
    const long = 'x'.repeat(200)
    const file = Buffer.concat([
      entry('<s>'),
      entry('▁Hi'),
      Buffer.from([(200 % 128) | 128, Math.floor(200 / 128)]),
      Buffer.from(long),
    ])
    const tokens = parseTokenizer(file)
    expect(tokens.map((t) => Buffer.from(t).toString())).toEqual(['<s>', '▁Hi', long])
    expect(detokenize([0, 1], tokens)).toBe('Hi')
  })
})

describe('loadMoonshine', () => {
  it('transcribes each stretch of speech and joins the text', async () => {
    const g = graphs([
      [2, 3, 1],
      [4, 1],
    ])
    const stt = await loadMoonshine(dir, g.make)
    const result = await stt.transcribe(seconds(12), detector([1, 3], [8, 10]), () => undefined)
    expect(result.text).toBe('Hello, world')
    expect(result.segments.map((s) => s.text)).toEqual(['Hello,', 'world'])
    expect(result.segments[0]!.start).toBeCloseTo(0.8, 0)
    expect(result.segments[1]!.end).toBeCloseTo(10.2, 0)
    // Every graph runs on the CPU (WebGPU fails on them).
    for (const call of g.spy.mock.calls) expect(call[1]).toEqual(['cpu'])
  })

  it('adds half a second of silence around each segment and feeds whole chunks', async () => {
    const g = graphs([[1]])
    const stt = await loadMoonshine(dir, g.make)
    await stt.transcribe(seconds(3), detector([1, 2]), () => undefined)
    // About 1.4 s of speech segment plus 1 s of padding, rounded up to 80 ms.
    expect(g.calls.audio[0]! % 1280).toBe(0)
    expect(g.calls.audio[0]! / 16000).toBeGreaterThan(2.3)
    expect(g.calls.audio[0]! / 16000).toBeLessThan(2.6)
  })

  it('returns nothing for audio without speech, without running the model', async () => {
    const g = graphs([[2, 1]])
    const stt = await loadMoonshine(dir, g.make)
    expect(await stt.transcribe(seconds(5), detector(), () => undefined)).toEqual({
      text: '',
      segments: [],
    })
    expect(g.calls.audio).toEqual([])
  })

  it('stops a looping decoder after 6.5 tokens per second of audio', async () => {
    const g = graphs([[4]])
    const stt = await loadMoonshine(dir, g.make)
    const { text } = await stt.transcribe(seconds(3), detector([1, 2]), () => undefined)
    const words = text.split(' ').length
    expect(words).toBeGreaterThanOrEqual(15)
    expect(words).toBeLessThanOrEqual(17)
  })

  it('checks for cancellation between segments', async () => {
    const g = graphs([[2, 1]])
    const stt = await loadMoonshine(dir, g.make)
    let calls = 0
    await expect(
      stt.transcribe(seconds(12), detector([1, 3], [8, 10]), () => {
        // Once on entry, once before the first segment, then cancelled before the second.
        if (++calls > 2) throw new Error('cancelled')
      }),
    ).rejects.toThrow('cancelled')
    expect(g.calls.audio).toHaveLength(1)
  })

  it('releases every graph', async () => {
    const g = graphs([[1]])
    await (await loadMoonshine(dir, g.make)).dispose()
    expect(g.calls.released.sort()).toEqual([
      'adapter',
      'cross_kv',
      'decoder_kv',
      'encoder',
      'frontend.model',
      'frontend.weights',
    ])
  })
})
