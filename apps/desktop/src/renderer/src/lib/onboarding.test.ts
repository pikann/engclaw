import { describe, expect, it } from 'vitest'
import {
  modelsFor,
  modelsNeedAction,
  nextStep,
  plannedSteps,
  previousStep,
  resumeStep,
} from './onboarding'

describe('onboarding steps', () => {
  it('shows a new profile every step', () => {
    expect(plannedSteps('new', [])).toEqual([
      'languages',
      'models',
      'dictionary',
      'quick',
      'account',
      'provider',
    ])
    expect(plannedSteps('upgrade', ['dictionary'])).toEqual(['dictionary'])
  })

  it('leaves the account step out of a new profile when this build has no Engclaw cloud', () => {
    expect(plannedSteps('new', [], ['account'])).toEqual([
      'languages',
      'models',
      'dictionary',
      'quick',
      'provider',
    ])
  })

  it('offers an upgrade the account step after the dictionaries, only when asked for', () => {
    expect(plannedSteps('upgrade', ['account', 'dictionary', 'models'])).toEqual([
      'models',
      'dictionary',
      'account',
    ])
    expect(plannedSteps('upgrade', ['models'])).toEqual(['models'])
  })

  it('shows someone upgrading only what needs action, never the languages', () => {
    expect(plannedSteps('upgrade', [])).toEqual([])
    expect(plannedSteps('upgrade', ['models', 'languages'])).toEqual(['models'])
  })

  it('resumes at the saved step, or the first when it is gone', () => {
    expect(resumeStep(['languages', 'models'], 'models')).toBe('models')
    expect(resumeStep(['languages', 'models'], null)).toBe('languages')
    expect(resumeStep(['models'], 'languages')).toBe('models')
    expect(resumeStep([], 'models')).toBeNull()
  })

  it('moves forward and back, ending after the last step', () => {
    const steps = ['languages', 'models'] as const
    expect(nextStep(steps, 'languages')).toBe('models')
    expect(nextStep(steps, 'models')).toBeNull()
    expect(previousStep(steps, 'models')).toBe('languages')
    expect(previousStep(steps, 'languages')).toBeNull()
  })

  it('asks for action only on an update to a model the learning language uses', () => {
    const models = [
      { id: 'phone', updateAvailable: false },
      { id: 'tts-ref', updateAvailable: true },
      { id: 'asr-zh', updateAvailable: false },
    ]
    expect(modelsNeedAction(modelsFor('en', models))).toBe(true)
    expect(modelsNeedAction(modelsFor('zh', models))).toBe(false)
  })
})
