import { CheckCircle2, Download } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { isLocale, SUPPORTED_LOCALES } from '@engclaw/i18n'
import type { OnboardingStepId } from '@engclaw/ipc-contract'
import { useModelDownload } from '@/components/download-models'
import { OnboardingFrame } from '@/components/onboarding/onboarding-frame'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { formatBytes } from '@/lib/format'
import { LearningLanguageSelect, useLearningLanguage } from '@/lib/learning-language'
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

function SkipButton({ upgrade, onNext, onDismiss }: StepProps) {
  const { t } = useTranslation()
  return (
    <Button variant="outline" data-testid="onboarding-skip" onClick={upgrade ? onDismiss : onNext}>
      {t(upgrade ? 'screens.onboarding.notNow' : 'screens.onboarding.skip')}
    </Button>
  )
}

function ContinueButton({ onNext }: Pick<StepProps, 'onNext'>) {
  const { t } = useTranslation()
  return (
    <Button data-testid="onboarding-continue" onClick={onNext}>
      {t('screens.onboarding.continue')}
    </Button>
  )
}

/** Interim content with the existing controls; ENGC-202 builds the designed picker. */
export function LanguagesStep(props: StepProps) {
  const { t, i18n } = useTranslation()
  return (
    <OnboardingFrame
      live
      steps={props.steps}
      at="languages"
      back={Boolean(props.onBack)}
      onBack={props.onBack}
      title={t('screens.onboarding.languages.title')}
      body={t('screens.onboarding.languages.body')}
      actions={
        <>
          <SkipButton {...props} />
          <ContinueButton onNext={props.onNext} />
        </>
      }
    >
      <div className="bg-card divide-border divide-y rounded-xl border shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <Label htmlFor="onboarding-app-language">{t('screens.onboarding.languages.app')}</Label>
          <Select
            value={i18n.resolvedLanguage}
            onValueChange={(language) => {
              if (isLocale(language)) void window.engclaw.settings.setLanguage({ language })
            }}
          >
            <SelectTrigger id="onboarding-app-language" data-testid="onboarding-app-language">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SUPPORTED_LOCALES.map((l) => (
                <SelectItem key={l} value={l}>
                  {t(`language.${l}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {/* The shared control, laid out as a row like the one above. */}
        <div className="[&>div]:justify-between [&_label]:text-foreground px-4 py-3">
          <LearningLanguageSelect />
        </div>
      </div>
      <p className="text-muted-foreground text-xs">{t('screens.onboarding.languages.follow')}</p>
    </OnboardingFrame>
  )
}

function Status({ done, children }: { done: boolean; children: ReactNode }) {
  const Icon = done ? CheckCircle2 : Download
  return (
    <p
      role="status"
      className={
        done
          ? 'bg-success-soft text-success-soft-foreground flex items-start gap-2 rounded-md p-3 text-sm'
          : 'bg-card flex items-start gap-2 rounded-xl border p-3 text-sm'
      }
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </p>
  )
}

/** Interim content around the existing download prompt; ENGC-204 builds the designed step. */
export function ModelsStep(props: StepProps) {
  const { t } = useTranslation()
  const { models, refresh } = useModels()
  const download = useModelDownload(() => void refresh())
  const missing = models?.filter((m) => m.state !== 'ready') ?? []
  const update = missing.some((m) => m.updateAvailable)
  const size = formatBytes(missing.reduce((n, m) => n + m.sizeBytes, 0))
  const ready = models !== null && missing.length === 0
  return (
    <OnboardingFrame
      live
      steps={props.steps}
      at="models"
      back={Boolean(props.onBack)}
      onBack={props.onBack}
      title={t(`screens.onboarding.models.${update ? 'updateTitle' : 'title'}`)}
      body={t(`screens.onboarding.models.${update ? 'updateBody' : 'body'}`)}
      actions={
        ready ? (
          <ContinueButton onNext={props.onNext} />
        ) : (
          <>
            <SkipButton {...props} />
            <Button
              disabled={models === null}
              data-testid="onboarding-download"
              onClick={download.open}
            >
              <Download />
              {t(update ? 'screens.launcher.update' : 'models.dl.start', { size })}
            </Button>
          </>
        )
      }
    >
      {models === null ? (
        <p role="status" className="text-muted-foreground text-sm">
          {t('screens.onboarding.models.checking')}
        </p>
      ) : ready ? (
        <Status done>{t('screens.onboarding.models.ready')}</Status>
      ) : (
        <Status done={false}>{t('models.dl.total', { size })}</Status>
      )}
      {download.dialog}
    </OnboardingFrame>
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
  const state = models?.every((m) => m.state === 'ready')
    ? 'done'
    : models?.some((m) => m.state === 'downloading')
      ? 'downloading'
      : 'skipped'
  const rows = [
    { key: 'app', value: t(`language.${i18n.resolvedLanguage}`), ok: true },
    { key: 'learn', value: t(`learning.${learning}`), ok: true },
    {
      key: 'models',
      value: models ? t(`screens.onboarding.done.models.${state}`) : '…',
      ok: state === 'done',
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
    </OnboardingFrame>
  )
}
