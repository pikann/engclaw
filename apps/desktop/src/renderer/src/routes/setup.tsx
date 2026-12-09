import { useCallback, useEffect, useState, type ComponentType } from 'react'
import { useNavigate } from 'react-router'
import type { OnboardingState, OnboardingStepId } from '@engclaw/ipc-contract'
import { DictionaryStep } from '@/components/onboarding/dictionary-step'
import { ModelsStep } from '@/components/onboarding/models-step'
import { ProviderStep, QuickAccessStep } from '@/components/onboarding/settings-steps'
import { isForReader } from '@/lib/dictionary-packs'
import { AccountStep } from '@/components/onboarding/account-step'
import { DoneScreen, LanguagesStep, type StepProps } from '@/components/onboarding/onboarding-steps'
import { LearningLanguageProvider } from '@/lib/learning-language'
import {
  modelsFor,
  modelsNeedAction,
  nextStep,
  plannedSteps,
  previousStep,
  resumeStep,
} from '@/lib/onboarding'

const SCREENS: Record<OnboardingStepId, ComponentType<StepProps>> = {
  account: AccountStep,
  languages: LanguagesStep,
  models: ModelsStep,
  dictionary: DictionaryStep,
  quick: QuickAccessStep,
  provider: ProviderStep,
}

interface Plan {
  flow: OnboardingState['flow']
  /** Fixed on entry, so the indicator does not change under the user's feet. */
  steps: OnboardingStepId[]
}

function OnboardingFlow() {
  const navigate = useNavigate()
  const [plan, setPlan] = useState<Plan | null>(null)
  const [current, setCurrent] = useState<OnboardingStepId | 'done'>('done')

  const save = useCallback(
    (flow: Plan['flow'], step: OnboardingStepId | null, done: boolean) =>
      // A failed write only means setup may be offered again.
      window.engclaw.app
        .updateSettings({ onboarding: { flow, step, done } })
        .catch(() => undefined),
    [],
  )
  const leave = useCallback(() => void navigate('/', { replace: true }), [navigate])

  useEffect(() => {
    let live = true
    const load = async () => {
      const settings = await window.engclaw.app.getSettings()
      const state = settings.onboarding
      if (!state || state.done) return leave()
      // If the models cannot be listed, an upgrade has nothing it can offer.
      const models = await window.engclaw.models.list().catch(() => [])
      const needAction: OnboardingStepId[] = []
      if (modelsNeedAction(modelsFor(settings.learningLanguage, models))) needAction.push('models')
      // Someone upgrading is asked about dictionaries when there is one in their language to get.
      const packs = await window.engclaw.dictionary
        .packs({ language: settings.learningLanguage })
        .catch(() => [])
      const language = await window.engclaw.settings.getLanguage()
      if (packs.some((p) => !p.installed && isForReader(p, language))) needAction.push('dictionary')
      // The account step is optional: offered while signed out, and absent from a build without it.
      const account = await window.engclaw.engclaw.status().catch(() => null)
      if (account?.configured && account.state !== 'signed-in') needAction.push('account')
      const steps = plannedSteps(state.flow, needAction, account?.configured ? [] : ['account'])
      const first = resumeStep(steps, state.step)
      if (!first) {
        await save(state.flow, null, true)
        return leave()
      }
      if (live) {
        setPlan({ flow: state.flow, steps })
        setCurrent(first)
      }
    }
    void load().catch(leave)
    return () => {
      live = false
    }
  }, [leave, save])

  if (!plan) return null
  const { flow, steps } = plan
  const close = async () => {
    await save(flow, null, true)
    leave()
  }
  if (current === 'done') return <DoneScreen steps={steps} onHome={leave} />

  const go = (step: OnboardingStepId) => {
    setCurrent(step)
    void save(flow, step, false)
  }
  const back = previousStep(steps, current)
  const next = async () => {
    const step = nextStep(steps, current)
    if (step) return go(step)
    if (flow === 'upgrade') return close()
    // Finished as soon as the summary shows, so quitting there does not bring setup back.
    await save(flow, null, true)
    setCurrent('done')
  }
  const Screen = SCREENS[current]!
  return (
    <Screen
      steps={steps}
      upgrade={flow === 'upgrade'}
      onBack={back ? () => go(back) : undefined}
      onNext={() => void next()}
      onDismiss={() => void close()}
    />
  )
}

/** First-run setup, full window, outside the app shell. */
export function SetupPage() {
  return (
    <LearningLanguageProvider>
      <main className="h-screen" data-testid="onboarding">
        <OnboardingFlow />
      </main>
    </LearningLanguageProvider>
  )
}
