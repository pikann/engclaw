import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { Catalog, fileUrl } from './catalog'

const catalog = Catalog.parse(
  JSON.parse(
    readFileSync(new URL('../../../apps/desktop/resources/models.json', import.meta.url), 'utf8'),
  ),
)

describe('bundled models.json', () => {
  it('pins every model to a full git SHA', () => {
    for (const m of catalog.models) expect(m.revision, m.id).toMatch(/^[0-9a-f]{40}$/)
  })

  // D19: models are fp32, except the 8-bit transcription model (D27) and reference voice (D33).
  it('ships 8-bit weights only for transcription and the reference voice', () => {
    const weights = (m: (typeof catalog.models)[number]) =>
      m.files.map((f) => f.path).filter((path) => /\.(onnx|ort)$/.test(path))
    const fp32 = catalog.models.filter((m) => !['stt-en', 'tts-ref'].includes(m.id))
    // The exported fp32 models are one file with the plain name; anything else is a new variant.
    for (const m of fp32) expect(weights(m), m.id).toEqual(['onnx/model.onnx'])

    const eightBit = Object.fromEntries(
      catalog.models.filter((m) => !fp32.includes(m)).map((m) => [m.id, weights(m)]),
    )
    const moonshine = 'model/small-streaming-en/quantized_26_11_07'
    expect(eightBit).toEqual({
      'stt-en': [
        'adapter',
        'cross_kv',
        'decoder_kv',
        'encoder',
        'frontend.model',
        'frontend.weights',
      ].map((name) => `${moonshine}/${name}.ort`),
      'tts-ref': ['onnx/model_quantized.onnx'],
    })
  })

  it('has unique model ids and pinned download URLs', () => {
    expect(new Set(catalog.models.map((m) => m.id)).size).toBe(catalog.models.length)
    const m = catalog.models[0]!
    expect(fileUrl(m, m.files[0]!)).toBe(
      `https://huggingface.co/${m.repo}/resolve/${m.revision}/${m.files[0]!.path}`,
    )
  })
})

describe('bundled dictionaries.json', () => {
  const packs = Catalog.parse(
    JSON.parse(
      readFileSync(
        new URL('../../../apps/desktop/resources/dictionaries.json', import.meta.url),
        'utf8',
      ),
    ),
  ).models

  it('pins every pack to one file of a dataset at a full git SHA', () => {
    expect(packs).toHaveLength(31)
    for (const m of packs) {
      expect(m.revision, m.id).toMatch(/^[0-9a-f]{40}$/)
      expect(m.revision, m.id).not.toMatch(/^0+$/)
      expect(m.type, m.id).toBe('dataset')
      expect(m.dictionary, m.id).toBeDefined()
      expect(m.files, m.id).toHaveLength(1)
      expect(m.id).toBe(`pack-${m.dictionary!.learningLanguage}-${m.dictionary!.targetLanguage}`)
    }
    expect(new Set(packs.map((m) => m.id)).size).toBe(packs.length)
  })
})
