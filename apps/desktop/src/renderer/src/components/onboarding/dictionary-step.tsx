import { useEffect, useId, useState } from 'react'
import { Download, WifiOff } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { DictionaryImport } from '@/components/dictionaries/dictionary-import'
import { DictionaryRow } from '@/components/dictionaries/dictionary-row'
import { metaText, originKey, pairText } from '@/components/dictionaries/dictionary-text'
import { PackStatus } from '@/components/dictionaries/pack-download'
import { OnboardingFrame } from '@/components/onboarding/onboarding-frame'
import type { StepProps } from '@/components/onboarding/onboarding-steps'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { languageName } from '@/lib/dictionaries'
import { offeredPacks, packLanguage } from '@/lib/dictionary-packs'
import { formatBytes, isolateLtr } from '@/lib/format'
import { useLearningLanguage } from '@/lib/learning-language'
import {
  downloadsFor,
  initialChoice,
  isOnlyOne,
  makeDefault,
  stepRows,
  toggle,
  type Change,
  type Choice,
  type Row,
} from '@/lib/onboarding-dictionaries'
import { useDictionaries } from '@/lib/use-dictionaries'
import { useDictionaryPacks } from '@/lib/use-dictionary-packs'
import { useOnline } from '@/lib/use-online'

const K = 'screens.onboarding.dictionary'

/**
 * The dictionaries definitions are read in. As on a Kindle, several can be on and one is the
 * default. Nothing is downloaded until the button that says how much is pressed.
 */
export function DictionaryStep({ steps, upgrade, onBack, onNext, onDismiss }: StepProps) {
  const { t, i18n } = useTranslation()
  const learning = useLearningLanguage()
  const dictionaries = useDictionaries(learning)
  const downloads = useDictionaryPacks(learning, () => void dictionaries.refresh())
  const online = useOnline()
  const listId = useId()
  const moreId = useId()
  const [chosen, setChosen] = useState<Choice | null>(null)
  const [more, setMore] = useState(false)
  const [query, setQuery] = useState('')
  const { list } = dictionaries
  const { packs } = downloads

  useEffect(() => {
    if (packs) setChosen((c) => c ?? initialChoice(packs, i18n.language))
  }, [packs, i18n.language])

  const ready = Boolean(list && packs && chosen)
  const rows = ready ? stepRows(list!, packs!, chosen!, i18n.language) : []
  const names = (tag: string) => [languageName(tag, i18n.language), languageName(tag, tag)]
  const others = offeredPacks(packs ?? [], query, names, i18n.language).filter(
    (p) => !rows.some((r) => r.id === p.id),
  )
  const otherRows: Row[] = others.map((pack) => ({
    id: pack.id,
    pack,
    on: false,
    isDefault: false,
  }))

  const apply = ({ choice, registry }: Change) => {
    setChosen(choice)
    if (!registry) return
    void (registry.action === 'default'
      ? dictionaries.setDefault(registry.id)
      : dictionaries.setEnabled(registry.id, registry.action === 'enable'))
  }

  const row = (r: Row) => {
    const d = r.installed
    const pair = pairText(i18n.language, d ?? r.pack)
    const target = languageName((d ?? r.pack).targetLanguage, i18n.language)
    return (
      <DictionaryRow
        key={r.id}
        id={r.id}
        name={d?.origin === 'imported' ? d.name : pair}
        line={
          d?.origin === 'builtin'
            ? t(learning === 'zh' ? `${K}.builtInZh` : `${K}.builtInEn`)
            : d?.origin === 'imported'
              ? pair
              : t(`${K}.packLine`, { language: target })
        }
        meta={
          d
            ? metaText(t, i18n.language, d)
            : `${isolateLtr(formatBytes(r.pack!.sizeBytes, i18n.language))} · ${r.pack!.license}`
        }
        badge={d ? t(originKey(d.origin)) : t(`${K}.recommended`)}
        on={r.on}
        isDefault={r.isDefault}
        only={isOnlyOne(rows, r.id)}
        onToggle={(on) => apply(toggle([...rows, ...otherRows], chosen!, r.id, on))}
        onDefault={() => apply(makeDefault(rows, chosen!, r.id))}
      >
        {r.pack && <PackStatus pack={r.pack} downloads={downloads} />}
      </DictionaryRow>
    )
  }

  const wanted = ready
    ? downloadsFor(rows, chosen!).filter((d) => !packs!.find((p) => p.id === d.id)?.downloading)
    : []
  const bytes = wanted.reduce((sum, d) => sum + d.bytes, 0)
  const reader = packLanguage(i18n.language)
  // The built-in dictionary already serves English readers; others are told when there is no pack.
  const noPack =
    ready &&
    reader !== 'en' &&
    !packs!.some((p) => p.targetLanguage === reader) &&
    !list!.some((d) => d.targetLanguage.split('-')[0] === reader)

  const proceed = () => {
    if (online)
      for (const { id, makeDefault, switchOff } of wanted)
        void downloads.download({ id, makeDefault, switchOff })
    onNext()
  }

  return (
    <OnboardingFrame
      live
      steps={steps}
      at="dictionary"
      back={Boolean(onBack)}
      onBack={onBack}
      title={t(`${K}.title`)}
      body={t(`${K}.body`)}
      actions={
        <>
          <Button
            variant="outline"
            data-testid="onboarding-skip"
            onClick={upgrade ? onDismiss : onNext}
          >
            {t(upgrade ? 'screens.onboarding.notNow' : 'screens.onboarding.skip')}
          </Button>
          <Button data-testid="onboarding-continue" disabled={!ready} onClick={proceed}>
            {wanted.length && online ? (
              <>
                <Download />
                {t(`${K}.download`, { size: isolateLtr(formatBytes(bytes, i18n.language)) })}
              </>
            ) : (
              t('screens.onboarding.continue')
            )}
          </Button>
        </>
      }
    >
      {!ready ? (
        <div className="space-y-2" aria-busy="true">
          <p role="status" className="sr-only">
            {t(`${K}.loading`)}
          </p>
          <Skeleton className="h-20 rounded-lg" />
          <Skeleton className="h-20 rounded-lg" />
        </div>
      ) : (
        <>
          {noPack && (
            <p
              role="status"
              className="bg-muted rounded-md p-3 text-sm"
              data-testid="onboarding-no-pack"
            >
              {t(`${K}.noPack`, {
                pair: pairText(i18n.language, {
                  learningLanguage: learning,
                  targetLanguage: reader,
                }),
              })}
            </p>
          )}
          {wanted.length > 0 && !online && (
            <p
              role="status"
              className="bg-warning-soft text-warning-soft-foreground flex items-center gap-2 rounded-md p-3 text-sm"
            >
              <WifiOff className="size-4 shrink-0" aria-hidden="true" />
              {t(`${K}.offline`)}
            </p>
          )}
          <section aria-labelledby={listId} className="space-y-2">
            <h2 id={listId} className="text-sm font-medium">
              {t(`${K}.forWords`, { language: t(`learning.${learning}`) })}
            </h2>
            <ul className="space-y-2" data-testid="onboarding-dictionaries">
              {rows.map(row)}
            </ul>
          </section>
          {(packs!.some((p) => !p.installed) || more) && (
            <Button
              variant="link"
              size="sm"
              className="px-0"
              aria-expanded={more}
              aria-controls={moreId}
              data-testid="more-dictionaries"
              onClick={() => setMore(!more)}
            >
              {t(`${K}.more`)}
            </Button>
          )}
          {more && (
            <div id={moreId} className="space-y-2">
              <Input
                type="search"
                aria-label={t(`${K}.moreSearch`)}
                placeholder={t(`${K}.moreSearch`)}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <ul aria-label={t(`${K}.more`)} className="space-y-2">
                {otherRows.map(row)}
              </ul>
            </div>
          )}
          <DictionaryImport
            onImported={(d) => {
              // The import is already on and default; a pack no longer claims that place.
              setChosen((c) => c && { ...c, preferred: null })
              if (d.learningLanguage === learning) void dictionaries.refresh()
            }}
          />
        </>
      )}
    </OnboardingFrame>
  )
}
