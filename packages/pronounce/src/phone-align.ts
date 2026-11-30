/**
 * CTC forced alignment of the expected phones to the phone model's posteriors: where each word is
 * spoken, and how well each of its phones fits there (goodness of pronunciation).
 */
import type { PhoneRecognition } from './compare'
import { normalizePhone } from './normalize'

/** Lowest score a phone can get (natural log ratio). */
export const ALIGNMENT_FLOOR = -12

export interface AlignedWord {
  /** Frame span of the word's phones, start inclusive, end exclusive. */
  start: number
  end: number
  /** Per phone, 0 if it was the best one between its neighbours; averaged and lowest. */
  mean: number
  min: number
}

export interface PhoneAlignment {
  /** One entry per word group; null for a word with no phone in the model's vocabulary. */
  words: (AlignedWord | null)[]
  /** Frames from the first aligned phone to the last, or null when nothing could be aligned. */
  span: [number, number] | null
}

/** Throws nothing: audio too short for the text gets the floor score over the whole clip. */
export function alignPhones(
  rec: PhoneRecognition,
  groups: readonly (readonly string[])[],
  lang = 'en',
): PhoneAlignment {
  const size = rec.vocab.length
  const blank = rec.vocab.indexOf('<pad>')
  /** Token ids of each normalized phone, and of all phones together. */
  const ids = new Map<string, number[]>()
  const phoneIds: number[] = []
  rec.vocab.forEach((token, i) => {
    if (i === blank || (token.startsWith('<') && token.endsWith('>'))) return
    phoneIds.push(i)
    const phone = normalizePhone(token, lang)
    const list = ids.get(phone)
    if (list) list.push(i)
    else ids.set(phone, [i])
  })
  /** Best log posterior among `tokens` in frame `f`. */
  const at = (f: number, tokens: readonly number[]) => {
    let best = -Infinity
    for (const i of tokens) best = Math.max(best, rec.logPosteriors[f * size + i]!)
    return best
  }

  const known = groups.flatMap((group, word) =>
    group.flatMap((phone) => {
      const tokens = ids.get(phone)
      return tokens ? [{ word, phone, tokens }] : []
    }),
  )
  const n = known.length
  const frames = rec.frames
  const perWord = (scores: readonly number[], spans: readonly [number, number][]) =>
    groups.map((_, word): AlignedWord | null => {
      const mine = known.flatMap((p, i) => (p.word === word ? [i] : []))
      if (!mine.length) return null
      const own = mine.map((i) => scores[i]!)
      return {
        start: spans[mine[0]!]![0],
        end: spans[mine.at(-1)!]![1],
        mean: own.reduce((a, b) => a + b, 0) / own.length,
        min: Math.min(...own),
      }
    })
  const unaligned = (): PhoneAlignment => ({
    words: perWord(
      known.map(() => ALIGNMENT_FLOOR),
      known.map(() => [0, frames]),
    ),
    span: null,
  })

  const repeats = known.filter((p, i) => i > 0 && p.phone === known[i - 1]!.phone).length
  // Too little audio to have said it all: the worst score, never a perfect one.
  if (!n || frames < n + repeats) return unaligned()

  // CTC states: blank, p0, blank, p1, ..., blank. State 2i+1 emits phone i.
  const states = 2 * n + 1
  const emit = (t: number, s: number) =>
    s % 2 === 0 ? rec.logPosteriors[t * size + blank]! : at(t, known[(s - 1) >> 1]!.tokens)
  /** How many states each state was entered from: 0 stay, 1 step, 2 skip a blank. */
  const back = new Uint8Array(frames * states)
  let previous = new Float64Array(states).fill(-Infinity)
  let current = new Float64Array(states)
  previous[0] = emit(0, 0)
  previous[1] = emit(0, 1)
  for (let t = 1; t < frames; t++) {
    for (let s = 0; s < states; s++) {
      let best = previous[s]!
      let from = 0
      if (s >= 1 && previous[s - 1]! > best) {
        best = previous[s - 1]!
        from = 1
      }
      // The blank between two phones may be skipped only if they differ.
      const i = (s - 1) >> 1
      const skippable = s % 2 === 1 && s >= 3 && known[i]!.phone !== known[i - 1]!.phone
      if (skippable && previous[s - 2]! > best) {
        best = previous[s - 2]!
        from = 2
      }
      current[s] = best + emit(t, s)
      back[t * states + s] = from
    }
    ;[previous, current] = [current, previous]
  }

  let s = previous[states - 2]! > previous[states - 1]! ? states - 2 : states - 1
  if (previous[s] === -Infinity) return unaligned()
  const first = new Int32Array(n)
  const last = new Int32Array(n).fill(-1)
  for (let t = frames - 1; t >= 0; t--) {
    if (s % 2 === 1) {
      const i = (s - 1) >> 1
      if (last[i]! < 0) last[i] = t
      first[i] = t
    }
    s -= back[t * states + s]!
  }

  const scores = known.map((p, i) => {
    // From just after the previous phone to just before the next one.
    const from = i ? Math.min(last[i - 1]! + 1, first[i]!) : 0
    const to = i < n - 1 ? Math.max(first[i + 1]!, last[i]! + 1) : frames
    let expected = -Infinity
    let best = -Infinity
    for (let f = from; f < to; f++) {
      expected = Math.max(expected, at(f, p.tokens))
      best = Math.max(best, at(f, phoneIds))
    }
    return Math.max(ALIGNMENT_FLOOR, expected - best)
  })
  return {
    words: perWord(
      scores,
      known.map((_, i) => [first[i]!, last[i]! + 1]),
    ),
    span: [first[0]!, last[n - 1]! + 1],
  }
}
