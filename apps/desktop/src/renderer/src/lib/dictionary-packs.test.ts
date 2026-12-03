import { describe, expect, it } from 'vitest'
import type { DictionaryPack } from '@engclaw/ipc-contract'
import { offeredPacks, packErrorKey, packLanguage } from './dictionary-packs'

const pack = (targetLanguage: string, installed = false): DictionaryPack => ({
  id: `pack-en-${targetLanguage}`,
  name: targetLanguage,
  learningLanguage: 'en',
  targetLanguage,
  license: 'CC BY-SA 4.0',
  sizeBytes: 1,
  entries: 1,
  installed,
  updateAvailable: false,
  downloading: false,
})
const names = (tag: string) => [{ vi: 'Vietnamese', fr: 'French', de: 'German' }[tag] ?? tag]

describe('dictionary packs on offer', () => {
  it('maps interface languages to pack languages', () => {
    expect(packLanguage('pt-BR')).toBe('pt')
    expect(packLanguage('zh-TW')).toBe('zh')
    expect(packLanguage('no')).toBe('nb')
  })

  it('puts the reader’s own language first and leaves installed packs out', () => {
    const list = [pack('de'), pack('vi'), pack('fr'), pack('es', true)]
    expect(offeredPacks(list, '', names, 'vi').map((p) => p.targetLanguage)).toEqual([
      'vi',
      'fr',
      'de',
    ])
    expect(offeredPacks(list, 'germ', names, 'vi').map((p) => p.targetLanguage)).toEqual(['de'])
  })

  it('words a full disk for dictionaries, not models', () => {
    expect(packErrorKey('DISK_SPACE')).toBe('dictionaries.noSpace')
    expect(packErrorKey('NETWORK')).toBe('models.error.NETWORK')
  })
})
