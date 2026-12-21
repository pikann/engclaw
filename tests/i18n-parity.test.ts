import { describe, expect, it } from 'vitest'
import {
  DEFAULT_LOCALE,
  i18nOptions,
  searchLocales,
  pickerLocales,
  localeCompleteness,
  RELEASE_BAR,
  pseudoString,
  pseudoLocalize,
  registerPseudoLocale,
  PSEUDO_LOCALE,
  localeEnglishName,
  LOCALE_META,
  NAMESPACES,
  SUPPORTED_LOCALES,
  resolveLocale,
  resources,
} from '../packages/i18n/src'
import { checkLocale } from '../packages/i18n/src/check'

const others = SUPPORTED_LOCALES.filter((l) => l !== DEFAULT_LOCALE)

describe('translation checks', () => {
  for (const ns of NAMESPACES) {
    for (const lng of others) {
      it(`${lng}/${ns}: no unknown keys, empty values, changed placeholders or wrong plural forms`, () => {
        const { problems } = checkLocale(lng, resources[DEFAULT_LOCALE]![ns], resources[lng]![ns])
        expect(problems).toEqual([])
      })
    }
  }

  it('reports completeness per locale', () => {
    for (const lng of others) {
      const rows = NAMESPACES.map((ns) =>
        checkLocale(lng, resources[DEFAULT_LOCALE]![ns], resources[lng]![ns]),
      )
      const done = rows.reduce((n, r) => n + r.translated, 0)
      const all = rows.reduce((n, r) => n + r.total, 0)
      expect(done / all, `${lng} is ${Math.round((100 * done) / all)}% translated`).toBeGreaterThan(
        0,
      )
    }
  })

  it('uses the English text when a translation is missing or empty', () => {
    expect(i18nOptions.returnEmptyString).toBe(false)
    expect(i18nOptions.fallbackLng).toBe(DEFAULT_LOCALE)
  })
})

describe('checkLocale', () => {
  const en = { a: 'Hi {{name}}', n_one: '{{count}} word', n_other: '{{count}} words' }
  const run = (tag: string, loc: object) => checkLocale(tag, en, loc).problems.join('\n')
  it('accepts a partly translated locale and reports its completeness', () => {
    const r = checkLocale('vi', en, { a: 'Chào {{name}}' })
    expect(r.problems).toEqual([])
    expect(r.completeness).toBe(0.5)
  })
  it('rejects unknown keys, empty values and changed placeholders', () => {
    expect(run('vi', { extra: 'x' })).toContain('extra: unknown key')
    expect(run('vi', { a: '' })).toContain('a: empty value')
    expect(run('vi', { a: 'Chào {{nom}}' })).toContain('a: placeholders')
    expect(run('vi', { a: 'Chào' })).toContain('a: placeholders')
  })
  it('requires the plural categories the language needs', () => {
    expect(run('vi', { n_one: '{{count}} từ', n_other: '{{count}} từ' })).toBe('')
    expect(run('vi', { n_other: '{{count}} từ' })).toContain('needs [one,other]')
    expect(run('ru', { n_one: 'a', n_few: 'b', n_many: 'c', n_other: 'd' })).toBe('')
    expect(run('ru', { n_one: 'a', n_other: 'd' })).toContain('needs [few,many,one,other]')
    expect(
      run('ar', { n_zero: 'a', n_one: 'b', n_two: 'c', n_few: 'd', n_many: 'e', n_other: 'f' }),
    ).toBe('')
  })
  it('lets a plural form drop {{count}}', () => {
    expect(run('en', { n_one: 'one word', n_other: '{{count}} words' })).toBe('')
  })
})

describe('locale registry', () => {
  it('has a metadata entry for every locale folder and no extras', () => {
    expect(Object.keys(LOCALE_META).sort()).toEqual([...SUPPORTED_LOCALES].sort())
  })
  it('has both namespaces and a valid direction for every locale', () => {
    for (const l of SUPPORTED_LOCALES) {
      expect(Object.keys(resources[l]!).sort()).toEqual([...NAMESPACES].sort())
      expect(['ltr', 'rtl']).toContain(LOCALE_META[l]!.dir)
      expect(LOCALE_META[l]!.name).not.toBe('')
    }
  })
})

describe('resolveLocale', () => {
  it('maps OS locales to supported ones, else en', () => {
    expect(resolveLocale('vi-VN')).toBe('vi')
    expect(resolveLocale('vi_VN')).toBe('vi')
    expect(resolveLocale('en-US')).toBe('en')
    expect(resolveLocale('zu-ZA')).toBe('en')
    expect(resolveLocale(undefined)).toBe('en')
    expect(resolveLocale([])).toBe('en')
  })
  it('uses the first matching entry of the preferred-language list', () => {
    expect(resolveLocale(['zu-ZA', 'vi-VN', 'en-US'])).toBe('vi')
  })
  const pool = ['en', 'pt-BR', 'zh-Hans', 'zh-Hant', 'sr-Latn']
  it('sends Traditional regions and scripts to Traditional Chinese', () => {
    for (const t of ['zh-TW', 'zh-HK', 'zh-MO', 'zh-Hant', 'zh-Hant-TW'])
      expect(resolveLocale(t, pool), t).toBe('zh-Hant')
  })
  it('sends Simplified regions and scripts to Simplified Chinese', () => {
    for (const t of ['zh-CN', 'zh-SG', 'zh-Hans', 'zh', 'zh-Hans-CN'])
      expect(resolveLocale(t, pool), t).toBe('zh-Hans')
  })
  it('matches a region to another region of the same language', () => {
    expect(resolveLocale('pt-PT', pool)).toBe('pt-BR')
    expect(resolveLocale('pt', pool)).toBe('pt-BR')
    expect(resolveLocale('sr-Latn-RS', pool)).toBe('sr-Latn')
  })
  it('prefers an exact tag and falls back to en when nothing matches', () => {
    expect(resolveLocale('pt-BR', [...pool, 'pt'])).toBe('pt-BR')
    expect(resolveLocale('de-DE', pool)).toBe('en')
  })
})

describe('searchLocales', () => {
  const pool = ['en', 'vi', 'de', 'pt-BR', 'zh-Hant']
  it('finds a language by native name, English name or tag, ignoring accents and case', () => {
    expect(searchLocales('vietnam', pool)).toEqual(['vi'])
    expect(searchLocales('TIENG', pool)).toEqual(['vi'])
    expect(searchLocales('german', pool)).toEqual(['de'])
    expect(searchLocales('pt', pool)).toEqual(['pt-BR'])
    expect(searchLocales('chinese trad', pool)).toEqual(['zh-Hant'])
  })
  it('returns everything for an empty query and nothing for no match', () => {
    expect(searchLocales('  ', pool)).toEqual(pool)
    expect(searchLocales('klingon', pool)).toEqual([])
  })
  it('names languages in English', () => {
    expect(localeEnglishName('vi')).toBe('Vietnamese')
  })
})

describe('pseudo-locale', () => {
  it('accents, lengthens by about 40% and keeps placeholders', () => {
    const out = pseudoString('Hello {{name}}, you have {{count}} words')
    expect(out).toMatch(/^\[.*\]$/)
    expect(out).toContain('{{name}}')
    expect(out).toContain('{{count}}')
    expect(out).not.toContain('Hello')
    const plain = 'Settings and preferences'
    expect(pseudoString(plain).length).toBeGreaterThanOrEqual(Math.round(plain.length * 1.4))
  })
  it('is generated from English, keeps every key and passes the translation checks', () => {
    registerPseudoLocale()
    registerPseudoLocale()
    expect(SUPPORTED_LOCALES.filter((l) => l === PSEUDO_LOCALE)).toHaveLength(1)
    for (const ns of NAMESPACES) {
      const en = resources[DEFAULT_LOCALE]![ns]
      expect(Object.keys(pseudoLocalize(en))).toEqual(Object.keys(en))
      expect(checkLocale(PSEUDO_LOCALE, en, resources[PSEUDO_LOCALE]![ns]).problems).toEqual([])
    }
  })
})

describe('release bar', () => {
  it('offers English and every language at or above the bar, and no language below it', () => {
    const offered = pickerLocales()
    expect(offered).toContain('en')
    for (const l of SUPPORTED_LOCALES.filter((x) => x !== 'en' && x !== PSEUDO_LOCALE))
      expect(offered.includes(l), l).toBe(localeCompleteness(l) >= RELEASE_BAR)
  })
  it('keeps a partly translated language out of the pickers', () => {
    expect(pickerLocales(1.01)).toEqual(
      SUPPORTED_LOCALES.filter((l) => l === 'en' || l === PSEUDO_LOCALE),
    )
  })
  it('reports English as fully translated', () => {
    expect(localeCompleteness('en')).toBe(1)
  })
})
