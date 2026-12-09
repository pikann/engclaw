import type { ModelStatus, OnboardingState, OnboardingStepId } from '@engclaw/ipc-contract'

/** The steps of setup, in order. */
export const ONBOARDING_STEPS: readonly OnboardingStepId[] = [
  'languages',
  'models',
  'dictionary',
  'quick',
  'account',
  'provider',
]

/**
 * What to show: everything for a new profile. Someone upgrading sees only the steps with
 * something to do, and never the language step. `unavailable` steps are left out of a new
 * profile's flow (the account step when this build has no Engclaw cloud).
 */
export function plannedSteps(
  flow: OnboardingState['flow'],
  needAction: readonly OnboardingStepId[],
  unavailable: readonly OnboardingStepId[] = [],
): OnboardingStepId[] {
  return ONBOARDING_STEPS.filter((step) =>
    flow === 'new'
      ? !unavailable.includes(step)
      : step !== 'languages' && needAction.includes(step),
  )
}

/** The saved step if it is still shown, otherwise the first one; null when there is nothing. */
export function resumeStep(
  steps: readonly OnboardingStepId[],
  saved: OnboardingStepId | null,
): OnboardingStepId | null {
  return (saved && steps.includes(saved) ? saved : steps[0]) ?? null
}

/** The step after `current`, or null when `current` is the last. */
export const nextStep = (
  steps: readonly OnboardingStepId[],
  current: OnboardingStepId,
): OnboardingStepId | null => steps[steps.indexOf(current) + 1] ?? null

export const previousStep = (
  steps: readonly OnboardingStepId[],
  current: OnboardingStepId,
): OnboardingStepId | null => steps[steps.indexOf(current) - 1] ?? null

/** The models the learning language uses (the same split as `useModels`). */
export const modelsFor = <M extends Pick<ModelStatus, 'id'>>(
  language: string,
  models: readonly M[],
): M[] => models.filter((m) => (language === 'zh') === (m.id === 'asr-zh'))

/** Something installed is outdated: an older version of a model, or a retired one. */
export const modelsNeedAction = (
  models: readonly Pick<ModelStatus, 'updateAvailable'>[],
): boolean => models.some((m) => m.updateAvailable)
