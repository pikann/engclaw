import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { EngclawStatus } from '@engclaw/ipc-contract'
import { AccountForm, SignedInCard } from '@/components/account/account-form'
import { notifyLlmChanged } from '@/lib/llm-events'
import { OnboardingFrame } from '@/components/onboarding/onboarding-frame'
import {
  ContinueButton,
  SkipButton,
  type StepProps,
} from '@/components/onboarding/onboarding-steps'

/** The step's frame; the form or the signed-in account is passed in. */
export function AccountStepView({
  props,
  signedIn,
  children,
}: {
  props: StepProps
  signedIn: boolean
  children: ReactNode
}) {
  const { t } = useTranslation()
  const key = signedIn ? 'signed' : ''
  return (
    <OnboardingFrame
      live
      steps={props.steps}
      at="account"
      back={Boolean(props.onBack)}
      onBack={props.onBack}
      title={t(`screens.onboarding.account.${key ? 'signedTitle' : 'title'}`)}
      body={t(`screens.onboarding.account.${key ? 'signedBody' : 'body'}`)}
      actions={signedIn ? <ContinueButton onNext={props.onNext} /> : <SkipButton {...props} />}
    >
      {children}
    </OnboardingFrame>
  )
}

/** First step, optional: sign in so data is saved to the account. Skip loses nothing. */
export function AccountStep(props: StepProps) {
  const [status, setStatus] = useState<EngclawStatus | null>(null)
  useEffect(() => {
    let live = true
    void window.engclaw.engclaw.status().then((s) => live && setStatus(s))
    return () => {
      live = false
    }
  }, [])
  const update = (s: EngclawStatus): void => {
    setStatus(s)
    notifyLlmChanged()
    if (s.state === 'signed-in') void window.engclaw.sync.join()
  }
  const signedIn = status?.state === 'signed-in'
  return (
    <AccountStepView props={props} signedIn={signedIn}>
      {status &&
        (signedIn ? (
          <SignedInCard status={status} onStatus={update} />
        ) : (
          // After signing in the flow goes straight on; the Google browser round trip included.
          <div className="border-border bg-card rounded-xl border px-5 py-6 shadow-xs">
            <AccountForm
              status={status}
              onStatus={update}
              onSignedIn={props.onNext}
              focusOnMount={false}
            />
          </div>
        ))}
    </AccountStepView>
  )
}
