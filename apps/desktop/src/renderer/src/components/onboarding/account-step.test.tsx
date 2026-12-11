import { renderToStaticMarkup } from 'react-dom/server'
import { createInstance } from 'i18next'
import { I18nextProvider, initReactI18next } from 'react-i18next'
import { beforeAll, describe, expect, it } from 'vitest'
import { i18nOptions } from '@engclaw/i18n'
import { AccountStepView } from './account-step'
import type { StepProps } from './onboarding-steps'

let i18n: ReturnType<typeof createInstance>
beforeAll(async () => {
  i18n = createInstance()
  await i18n.use(initReactI18next).init({ ...i18nOptions, ns: [...i18nOptions.ns], lng: 'en' })
})

const steps = ['languages', 'models', 'dictionary', 'quick', 'account', 'provider'] as const
const noop = (): void => {}
const render = (signedIn: boolean, extra: Partial<StepProps> = {}): string =>
  renderToStaticMarkup(
    <I18nextProvider i18n={i18n}>
      <AccountStepView
        props={{ steps, upgrade: false, onNext: noop, onDismiss: noop, ...extra }}
        signedIn={signedIn}
      >
        <p data-testid="inner">form</p>
      </AccountStepView>
    </I18nextProvider>,
  )

describe('AccountStepView', () => {
  it('explains what signing in gives and says it is optional, with Skip and no Back', () => {
    const html = render(false)
    expect(html).toContain('Sign in to sync your data')
    expect(html).toContain('Optional.')
    expect(html).toContain('data-testid="onboarding-skip"')
    expect(html).toContain('Skip for now')
    expect(html).not.toContain('data-testid="onboarding-continue"')
    expect(html).not.toContain('data-testid="onboarding-back"')
    expect(html).toContain('data-testid="onboarding-step-account"')
  })

  it('offers Not now to a profile that is upgrading', () => {
    const html = render(false, { upgrade: true })
    expect(html).toContain('Not now')
    expect(html).not.toContain('Skip for now')
  })

  it('shows the account and Continue, not Skip, when already signed in', () => {
    const html = render(true)
    expect(html).toContain('You are signed in')
    expect(html).toContain('data-testid="onboarding-continue"')
    expect(html).not.toContain('data-testid="onboarding-skip"')
    expect(html).toContain('data-testid="inner"')
  })

  it('marks the first of the steps as the current one', () => {
    const html = render(false)
    expect(html).toMatch(/aria-current="step"[^>]*data-testid="onboarding-step-account"/)
  })
})
