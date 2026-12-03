import { useEffect, useId } from 'react'
import { useTranslation } from 'react-i18next'
import type { LearningLanguage } from '@engclaw/ipc-contract'
import { DictionaryImport } from '@/components/dictionaries/dictionary-import'
import { DictionaryList } from '@/components/dictionaries/dictionary-list'
import { PackOffers } from '@/components/dictionaries/pack-offers'
import { useDictionaryPacks } from '@/lib/use-dictionary-packs'
import { useDictionaries } from '@/lib/use-dictionaries'
import { useLearningLanguage } from '@/lib/learning-language'

function Group({
  language,
  dictionaries,
}: {
  language: LearningLanguage
  dictionaries: ReturnType<typeof useDictionaries>
}) {
  const { t } = useTranslation()
  const headingId = useId()
  const title = t('screens.onboarding.dictionary.forWords', { language: t(`learning.${language}`) })
  const downloads = useDictionaryPacks(language, () => void dictionaries.refresh())
  const { refresh } = downloads
  const installed = dictionaries.list?.map((d) => d.id).join()
  useEffect(() => void refresh(), [installed, refresh])
  const alone = dictionaries.list?.every((d) => d.origin === 'builtin')
  return (
    <section aria-labelledby={headingId} className="space-y-2">
      <h3 id={headingId} className="text-sm font-medium">
        {title}
      </h3>
      <DictionaryList
        language={language}
        dictionaries={dictionaries}
        downloads={downloads}
        label={title}
      />
      {alone && <p className="text-muted-foreground text-xs">{t('dictionaries.empty')}</p>}
      <PackOffers downloads={downloads} />
    </section>
  )
}

/** Settings → Dictionaries: every dictionary, grouped by the language being learned. */
export function DictionariesPanel() {
  const { t } = useTranslation()
  const headingId = useId()
  const learning = useLearningLanguage()
  const english = useDictionaries('en')
  const chinese = useDictionaries('zh')
  const groups = [
    { language: 'en' as const, dictionaries: english },
    { language: 'zh' as const, dictionaries: chinese },
  ]
  // The language being learned comes first.
  if (learning === 'zh') groups.reverse()
  return (
    <section aria-labelledby={headingId} className="space-y-5">
      <div>
        <h2 id={headingId} className="text-base font-semibold">
          {t('screens.onboarding.done.row.dictionary')}
        </h2>
        <p className="text-muted-foreground text-sm">{t('dictionaries.hint')}</p>
      </div>
      <DictionaryImport
        onImported={(d) => void (d.learningLanguage === 'zh' ? chinese : english).refresh()}
      />
      {groups.map((group) => (
        <Group key={group.language} {...group} />
      ))}
    </section>
  )
}
