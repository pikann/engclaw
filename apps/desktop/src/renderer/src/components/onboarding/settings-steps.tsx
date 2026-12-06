import { useTranslation } from 'react-i18next'
import { LlmProviderPanel } from '@/components/llm-provider-panel'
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
  ...props
}: StepProps & { at: 'quick' | 'provider'; children: React.ReactNode }) {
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
          <ContinueButton onNext={props.onNext} />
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

/** An OpenAI-compatible provider for the AI features; optional, and saved by its own button. */
export function ProviderStep(props: StepProps) {
  return (
    <SettingsStep {...props} at="provider">
      <LlmProviderPanel />
    </SettingsStep>
  )
}
