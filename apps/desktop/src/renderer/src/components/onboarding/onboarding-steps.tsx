import { useEffect, useState } from 'react'
import { CheckCircle2, Download } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { isLocale, localeName, pickerLocales } from '@engclaw/i18n'
import type { EngclawStatus, OnboardingStepId } from '@engclaw/ipc-contract'
import { PackStatus } from '@/components/dictionaries/pack-download'
import { LanguagesStepView } from '@/components/onboarding/languages-step-view'
import { useDictionaries } from '@/lib/use-dictionaries'
import { useDictionaryPacks } from '@/lib/use-dictionary-packs'
import { OnboardingFrame } from '@/components/onboarding/onboarding-frame'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { formatBytes } from '@/lib/format'
import { useChangeLearningLanguage, useLearningLanguage } from '@/lib/learning-language'
import { aggregateProgress } from '@/lib/model-download'
import { useModelQueue } from '@/lib/use-model-queue'
import { useModels } from '@/lib/use-models'

/** What the shell gives every step. */
export interface StepProps {
  steps: readonly OnboardingStepId[]
  /** An upgrade offers "Not now", which closes setup; a new profile can skip each step. */
  upgrade: boolean
  /** Absent on the first step. */
  onBack?: () => void
  onNext: () => void
  onDismiss: () => void
}

export function SkipButton({ upgrade, onNext, onDismiss }: StepProps) {
  const { t } = useTranslation()
  return (
    <Button variant="outline" data-testid="onboarding-skip" onClick={upgrade ? onDismiss : onNext}>
      {t(upgrade ? 'screens.onboarding.notNow' : 'screens.onboarding.skip')}
    </Button>
  )
}

export function ContinueButton({ onNext }: Pick<StepProps, 'onNext'>) {
  const { t } = useTranslation()
  return (
    <Button data-testid="onboarding-continue" onClick={onNext}>
      {t('screens.onboarding.continue')}
    </Button>
  )
}

/** The language of the app, which applies at once everywhere, and the language to learn. */
export function LanguagesStep(props: StepProps) {
  const { i18n } = useTranslation()
  const learning = useLearningLanguage()
  const { change, saving, error } = useChangeLearningLanguage()
  const [query, setQuery] = useState('')
  return (
    <LanguagesStepView
      live
      steps={props.steps}
      back={Boolean(props.onBack)}
      onBack={props.onBack}
      locales={pickerLocales()}
      // Main persisted the OS preference match on first run, so this is already preselected.
      appLanguage={i18n.language}
      learning={learning}
      query={query}
      onQuery={setQuery}
      onAppLanguage={(language) => {
        if (isLocale(language)) void window.engclaw.settings.setLanguage({ language })
      }}
      onLearning={change}
      saving={saving}
      error={error}
      actions={
        <>
          <SkipButton {...props} />
          <ContinueButton onNext={props.onNext} />
        </>
      }
    />
  )
}

/** The summary after the last step of a new profile. */
export function DoneScreen({
  steps,
  onHome,
}: {
  steps: readonly OnboardingStepId[]
  onHome: () => void
}) {
  const { t, i18n } = useTranslation()
  const learning = useLearningLanguage()
  const { models } = useModels()
  const queue = useModelQueue()
  const state = models?.every((m) => m.state === 'ready')
    ? 'done'
    : queue.run === 'downloading' || models?.some((m) => m.state === 'downloading')
      ? 'downloading'
      : 'skipped'
  const progress = aggregateProgress(queue.queue, queue.progress)
  const dictionaries = useDictionaries(learning)
  const downloads = useDictionaryPacks(learning, () => void dictionaries.refresh())
  const inUse = dictionaries.list?.filter((d) => d.enabled) ?? []
  const preferred = inUse.find((d) => d.isDefault)
  const [account, setAccount] = useState<EngclawStatus | null>(null)
  useEffect(() => {
    void window.engclaw.engclaw.status().then(setAccount)
  }, [])
  const arriving = downloads.packs?.filter((p) => p.downloading || downloads.errors[p.id]) ?? []
  const rows = [
    // Only said when there is an account to mention; setup never asks about it again.
    ...(account?.state === 'signed-in'
      ? [
          {
            key: 'account',
            value: t('account.signedInAs', { email: account.email ?? '' }),
            ok: true,
          },
        ]
      : []),
    { key: 'app', value: localeName(i18n.resolvedLanguage ?? i18n.language), ok: true },
    { key: 'learn', value: t(`learning.${learning}`), ok: true },
    {
      key: 'models',
      value: models ? t(`screens.onboarding.done.models.${state}`) : '…',
      ok: state === 'done',
    },
    {
      key: 'dictionary',
      value: preferred
        ? t(`screens.onboarding.done.dictionaries.${inUse.length > 1 ? 'more' : 'one'}`, {
            name: preferred.name,
            n: inUse.length - 1,
          })
        : '…',
      ok: arriving.length === 0,
    },
  ]
  return (
    <OnboardingFrame
      live
      steps={steps}
      at="done"
      title={t('screens.onboarding.done.title')}
      body={t('screens.onboarding.done.body')}
      actions={
        <Button data-testid="onboarding-home" onClick={onHome}>
          {t('screens.onboarding.done.home')}
        </Button>
      }
    >
      <dl className="bg-card divide-border divide-y rounded-xl border shadow-xs">
        {rows.map((r) => (
          <div
            key={r.key}
            className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3"
            data-testid={`onboarding-summary-${r.key}`}
          >
            <dt className="text-muted-foreground w-40 text-sm">
              {t(`screens.onboarding.done.row.${r.key}`)}
            </dt>
            <dd className="flex min-w-0 flex-1 basis-48 items-center gap-2 text-sm font-medium">
              {r.ok ? (
                <CheckCircle2 aria-hidden="true" className="text-success size-4 shrink-0" />
              ) : (
                <Download aria-hidden="true" className="text-muted-foreground size-4 shrink-0" />
              )}
              <span className="min-w-0 wrap-break-word">{r.value}</span>
            </dd>
          </div>
        ))}
      </dl>
      {arriving.map((pack) => (
        <div key={pack.id} data-testid={`onboarding-pack-${pack.id}`}>
          <p className="text-sm">{pack.name}</p>
          <PackStatus pack={pack} downloads={downloads} />
          {downloads.errors[pack.id] && (
            <Button variant="outline" size="sm" onClick={() => void downloads.download(pack.id)}>
              {t('screens.onboarding.retry')}
            </Button>
          )}
        </div>
      ))}
      {state === 'downloading' && queue.queue.length > 0 && (
        <div className="space-y-1.5" data-testid="onboarding-summary-progress">
          <Progress value={progress.percent} aria-label={t('models.dl.progressLabel')} />
          <p className="text-muted-foreground flex justify-between gap-2 text-xs tabular-nums">
            <span>
              {t('models.progress', {
                received: formatBytes(progress.receivedBytes),
                total: formatBytes(progress.totalBytes),
              })}
            </span>
            <span>{progress.percent}%</span>
          </p>
        </div>
      )}
    </OnboardingFrame>
  )
}
