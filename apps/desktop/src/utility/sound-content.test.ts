import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'
import { SENTENCE_HIT_RATIO, SOUNDS } from '@engclaw/game'
import { CachedPhonemizer } from '@engclaw/pronounce'
import { EspeakProcess } from './espeak'
import { resolveEspeak } from './espeak-binary'

/** Prefers the espeak-ng staged for the app, so the content is checked with what ships. */
const espeak = resolveEspeak(
  process.env,
  undefined,
  undefined,
  fileURLToPath(new URL('../../resources', import.meta.url)),
)
const available = spawnSync(espeak.binary, ['--version'], { timeout: 2000 }).status === 0

describe.skipIf(!available)('IPA learning content (real espeak-ng)', () => {
  const phonemizer = new CachedPhonemizer(new EspeakProcess(espeak))
  afterAll(() => phonemizer.dispose())

  const phonesOf = async (text: string) => phonemizer.getExpectedPhones(text)
  const count = (phones: string[], phone: string) => phones.filter((p) => p === phone).length

  it('every practice word, example and pair target has its sound', async () => {
    const wrong: string[] = []
    for (const s of SOUNDS)
      for (const word of [s.example, ...s.words, ...s.pairs.map((p) => p[0])]) {
        const phones = await phonesOf(word)
        if (!phones.includes(s.phone)) wrong.push(`${s.id}: ${word} -> ${phones.join(' ')}`)
      }
    expect(wrong).toEqual([])
  }, 60_000)

  it('the two words of a pair sound different', async () => {
    const same: string[] = []
    for (const s of SOUNDS)
      for (const [a, b] of s.pairs)
        if ((await phonesOf(a)).join(' ') === (await phonesOf(b)).join(' '))
          same.push(`${s.id}: ${a} / ${b}`)
    expect(same).toEqual([])
  }, 60_000)

  it('every sentence packs its sound enough to allow a miss', async () => {
    const thin: string[] = []
    for (const s of SOUNDS) {
      const phones = await phonesOf(s.sentence)
      const n = count(phones, s.phone)
      if (n < 3 || Math.ceil(n * SENTENCE_HIT_RATIO) < 1)
        thin.push(`${s.id}: ${n} ${phones.join(' ')}`)
    }
    expect(thin).toEqual([])
  }, 60_000)
})
