import { describe, expect, it } from 'vitest'
import type { DictionaryLookupResult } from '@engclaw/ipc-contract'
import { dictionaryChoices } from './dictionary-choices'

const result = (dictionaryId: string) => ({
  dictionaryId,
  name: dictionaryId,
  targetLanguage: 'vi',
  isDefault: false,
  entries: [],
})
const found = (...ids: string[]): DictionaryLookupResult => ({
  defaultDictionary: { id: 'mine', name: 'Mine' },
  results: ids.map(result),
})
const ids = (...args: Parameters<typeof dictionaryChoices>) =>
  dictionaryChoices(...args).map((c) => c.id)

describe('dictionaryChoices', () => {
  it('keeps the lookup order, default first', () => {
    expect(ids(found('mine', 'builtin-en'), true, 'en')).toEqual(['mine', 'builtin-en'])
  })

  it('keeps the built-in page reachable when it is switched off', () => {
    expect(ids(found('mine'), true, 'en')).toEqual(['mine', 'builtin-en'])
  })

  it('offers no built-in page for a word the built-in dictionary lacks', () => {
    expect(ids(found('mine', 'builtin-en'), false, 'en')).toEqual(['mine'])
  })

  it('falls back to the built-in page when the lookup failed', () => {
    expect(ids(null, true, 'zh')).toEqual(['cc-cedict'])
    expect(ids(null, false, 'en')).toEqual([])
  })
})
