import { describe, expect, it } from 'vitest'
import type { DictionaryPack, InstalledDictionary } from '@engclaw/ipc-contract'
import {
  downloadsFor,
  initialChoice,
  makeDefault,
  stepRows,
  toggle,
  type Choice,
} from './onboarding-dictionaries'

const pack = (targetLanguage: string): DictionaryPack => ({
  id: `pack-en-${targetLanguage}`,
  name: targetLanguage,
  learningLanguage: 'en',
  targetLanguage,
  license: 'CC BY-SA 4.0',
  sizeBytes: 100,
  entries: 1,
  installed: false,
  updateAvailable: false,
  downloading: false,
})
const builtIn: InstalledDictionary = {
  id: 'builtin-en',
  name: 'Engclaw English',
  origin: 'builtin',
  learningLanguage: 'en',
  targetLanguage: 'en',
  source: '',
  license: '',
  attribution: '',
  url: '',
  version: '',
  bytes: 1,
  entries: 1,
  enabled: true,
  isDefault: true,
}
const packs = [pack('fr'), pack('vi')]
const rows = (choice: Choice, language = 'vi', installed = [builtIn]) =>
  stepRows(installed, packs, choice, language)
const view = (choice: Choice, language = 'vi') =>
  rows(choice, language).map((r) => `${r.id}${r.on ? '' : ':off'}${r.isDefault ? '*' : ''}`)

describe('dictionary setup', () => {
  it('starts with the pack for the pair on and the built-in dictionary as default', () => {
    const start = initialChoice(packs, 'vi')
    expect(view(start)).toEqual(['pack-en-vi', 'builtin-en*'])
    expect(downloadsFor(rows(start), start)).toMatchObject([{ makeDefault: false }])
    expect(view(initialChoice(packs, 'fa'), 'fa')).toEqual(['builtin-en*'])
  })

  it('adds a pack of another language and can make it the default', () => {
    let choice = initialChoice(packs, 'vi')
    choice = toggle(
      [...rows(choice), { id: 'pack-en-fr', pack: packs[0]!, on: false, isDefault: false }],
      choice,
      'pack-en-fr',
      true,
    ).choice
    choice = makeDefault(rows(choice), choice, 'pack-en-fr').choice
    expect(view(choice)).toEqual(['pack-en-fr*', 'pack-en-vi', 'builtin-en'])
    expect(downloadsFor(rows(choice), choice).map((d) => [d.id, d.makeDefault])).toEqual([
      ['pack-en-fr', true],
      ['pack-en-vi', false],
    ])
  })

  it('passes the default on when the default is switched off', () => {
    const first = initialChoice(packs, 'vi')
    const start = makeDefault(rows(first), first, 'pack-en-vi').choice
    const change = toggle(rows(start), start, 'pack-en-vi', false)
    expect(change.registry).toEqual({ action: 'default', id: 'builtin-en' })
    expect(view(change.choice)).toEqual(['pack-en-vi:off', 'builtin-en*'])
    expect(downloadsFor(rows(change.choice), change.choice)).toEqual([])
  })

  it('never switches off the last one, and defers the last installed one to the download', () => {
    const only = initialChoice(packs, 'fa')
    expect(toggle(rows(only, 'fa'), only, 'builtin-en', false)).toEqual({ choice: only })
    const start = initialChoice(packs, 'vi')
    const change = toggle(rows(start), start, 'builtin-en', false)
    expect(change.registry).toBeUndefined()
    expect(view(change.choice)).toEqual(['pack-en-vi*', 'builtin-en:off'])
    expect(downloadsFor(rows(change.choice), change.choice)[0]!.switchOff).toEqual(['builtin-en'])
  })
})
