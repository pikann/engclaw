import type { SettingsStore } from './store/settings-store'

/**
 * Decides once, at the first launch that has no setup state, whether this profile is new (every
 * step) or was already in use (only the steps that need action).
 */
export function startOnboarding(
  settings: Pick<SettingsStore, 'get' | 'update'>,
  profile: { existing: boolean; skip: boolean },
): void {
  const current = settings.get().onboarding
  if (profile.skip) {
    if (!current?.done) settings.update({ onboarding: { flow: 'new', done: true, step: null } })
  } else if (!current) {
    const flow = profile.existing ? 'upgrade' : 'new'
    settings.update({ onboarding: { flow, done: false, step: null } })
  }
}
