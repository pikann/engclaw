import type { TFunction } from 'i18next'
import type { InstalledDictionary } from '@engclaw/ipc-contract'
import { languageName } from '@/lib/dictionaries'
import { formatBytes, formatNumber, isolateLtr } from '@/lib/format'

/** What it translates. The arrow is isolated, so it points the right way in either direction. */
export const pairText = (
  language: string,
  d: { learningLanguage: string; targetLanguage: string },
): string =>
  `${languageName(d.learningLanguage, language)} → ${languageName(d.targetLanguage, language)}`

/** Size, entry count, licence and source, as far as each is known. */
export const metaText = (t: TFunction, language: string, d: InstalledDictionary): string =>
  [
    d.bytes ? isolateLtr(formatBytes(d.bytes, language)) : '',
    d.entries
      ? t('dictionaries.entries', {
          count: d.entries,
          formatted: formatNumber(d.entries, language),
        })
      : '',
    d.license,
    d.source && d.source !== d.name ? d.source : '',
  ]
    .filter(Boolean)
    .join(' · ')

const ORIGIN = { builtin: 'included', pack: 'downloaded', imported: 'imported' } as const
export const originKey = (origin: InstalledDictionary['origin']) =>
  `screens.onboarding.dictionary.${ORIGIN[origin]}` as const
