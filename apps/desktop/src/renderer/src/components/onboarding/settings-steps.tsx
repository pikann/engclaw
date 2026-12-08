import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { LlmProviderPanel, type LlmProviderCommit } from '@/components/llm-provider-panel'
import { OnboardingFrame } from '@/components/onboarding/onboarding-frame'
import {
  ContinueButton,
  SkipButton,
  type StepProps,
} from '@/components/onboarding/onboarding-steps'
import { QuickAccessCard } from '@/components/translate/quick-access-settings'

/** Setup step that hosts a settings card as it is in Settings, so both stay one thing. */
function SettingsStep({
  at,
  children,
  next,
  ...props
}: StepProps & {
  at: 'quick' | 'provider'
  children: React.ReactNode
  /** Replaces the plain Continue button, for a step that must save first. */
  next?: React.ReactNode
}) {
  const { t } = useTranslation()
  return (
    <OnboardingFrame
      live
      steps={props.steps}
      at={at}
      back={Boolean(props.onBack)}
      onBack={props.onBack}
      title={t(`screens.onboarding.${at}.title`)}
      body={t(`screens.onboarding.${at}.body`)}
      actions={
        <>
          <SkipButton {...props} />
          {next ?? <ContinueButton onNext={props.onNext} />}
        </>
      }
    >
      {children}
    </OnboardingFrame>
  )
}

/** The tray, the shortcut and the floating button; everything applies as it is changed. */
export function QuickAccessStep(props: StepProps) {
  return (
    <SettingsStep {...props} at="quick">
      <QuickAccessCard />
    </SettingsStep>
  )
}

/** An OpenAI-compatible provider for the AI features; optional, and Continue saves what was entered. */
export function ProviderStep(props: StepProps) {
  const { t } = useTranslation()
  const commit = useRef<LlmProviderCommit | null>(null)
  const [saving, setSaving] = useState(false)
  const next = async (): Promise<void> => {
    setSaving(true)
    const ok = (await commit.current?.()) ?? true
    setSaving(false)
    if (ok) props.onNext()
  }
  return (
    <SettingsStep
      {...props}
      at="provider"
      next={
        <Button data-testid="onboarding-continue" disabled={saving} onClick={() => void next()}>
          {t('screens.onboarding.continue')}
        </Button>
      }
    >
      <LlmProviderPanel commitRef={commit} />
    </SettingsStep>
  )
}
