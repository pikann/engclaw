import { describe, expect, it } from 'vitest'
import { poseFor, REST_POSE } from './articulation'
import { mandarinGuide } from './mandarin-pronunciation'
import { syllableSounds } from './mandarin-sounds'
import { splitPhones } from './viseme'

const sounds = (pinyin: string) => mandarinGuide(pinyin).map(syllableSounds)

describe('syllableSounds', () => {
  it.each([
    ['bā', ['p', 'a']],
    ['hǎo', ['x', 'a', 'u']],
    ['zhèng', ['ʈʂ', 'ʂ', 'ə', 'ŋ']],
    ['zhōng', ['ʈʂ', 'ʂ', 'ʊ', 'ŋ']],
    ['zhī', ['ʈʂ', 'ʂ', 'ɻ']],
    ['sì', ['s', 'ɹ']],
    ['rì', ['ɻ']],
    ['xué', ['ɕ', 'y', 'e']],
    ['xiōng', ['ɕ', 'j', 'ʊ', 'ŋ']],
    ['wén', ['w', 'ə', 'n']],
    ['wǒ', ['w', 'o']],
    ['yú', ['y']],
    ['yo', ['j', 'o']],
    ['nǚ', ['n', 'y']],
    ['ér', ['ɚ']],
    ['ng', ['ŋ']],
  ])('%s', (pinyin, expected) => {
    expect(sounds(pinyin)).toEqual([expected])
  })

  it('draws a shape for every sound of a sentence', () => {
    const all = sounds('nǐ hǎo wǒ zhèng zài xué xí zhōng wén qù chī fàn liǎng ge yuè').flat()
    expect(all.length).toBeGreaterThan(30)
    for (const phone of all.flatMap(splitPhones)) {
      if (!['aɪ', 'eɪ', 'oʊ', 'aʊ'].includes(phone))
        expect(poseFor(phone), phone).not.toBe(REST_POSE)
    }
  })
})
