import { renderToStaticMarkup } from 'react-dom/server'
import { createInstance } from 'i18next'
import { I18nextProvider, initReactI18next } from 'react-i18next'
import { beforeAll, describe, expect, it } from 'vitest'
import { i18nOptions, resources } from '@engclaw/i18n'
import { EngclawErrorCode, type EngclawFlowResult, type EngclawStatus } from '@engclaw/ipc-contract'
import { AccountFormView, type AccountFormViewProps } from './account-form-view'
import { errorKeyOf, fieldOfError, missingFields, outcomeOf } from './account-form-state'

let i18n: ReturnType<typeof createInstance>
beforeAll(async () => {
  i18n = createInstance()
  await i18n.use(initReactI18next).init({ ...i18nOptions, ns: [...i18nOptions.ns], lng: 'en' })
})

const noop = (): void => {}
const base: AccountFormViewProps = {
  mode: 'signIn',
  values: { email: '', password: '', code: '' },
  onChange: noop,
  onSubmit: noop,
  onMode: noop,
  onResend: noop,
  onGoogle: noop,
  onCancelGoogle: noop,
  busy: false,
  waitingForBrowser: false,
  error: null,
  errorField: null,
  missing: [],
  offerResend: false,
  googleAvailable: true,
  blocked: null,
}
const render = (p: Partial<AccountFormViewProps> = {}): string =>
  renderToStaticMarkup(
    <I18nextProvider i18n={i18n}>
      <AccountFormView {...base} {...p} />
    </I18nextProvider>,
  )

/** The opening tag of the element with this test id. */
const tag = (html: string, id: string): string =>
  new RegExp(`<[a-z]+[^>]*data-testid="${id}"[^>]*>`).exec(html)?.[0] ?? ''

const status: EngclawStatus = {
  state: 'signed-out',
  configured: true,
  secureStorage: true,
  email: null,
  entitlements: null,
}
const fail = (code: EngclawErrorCode): EngclawFlowResult => ({ ok: false, code, status })
const next = (n: 'signed-in' | 'confirm' | 'reset' | 'sign-in'): EngclawFlowResult => ({
  ok: true,
  next: n,
  status,
})

describe('AccountFormView states', () => {
  it('sign in: email, password, Google, forgot and create-account links', () => {
    const html = render()
    expect(html).toContain('data-mode="signIn"')
    expect(html).toContain('Sign in to Engclaw')
    expect(html).toContain('data-testid="account-email"')
    expect(tag(html, 'account-password')).toContain('autoComplete="current-password"')
    expect(html).toContain('data-testid="account-google"')
    expect(html).toContain('Forgot password?')
    expect(html).toContain('New to Engclaw? Create an account')
    expect(html).not.toContain('data-testid="account-code"')
  })

  it('sign up: new-password field with the rule, link back to sign in', () => {
    const html = render({ mode: 'signUp' })
    expect(html).toContain('Create your Engclaw account')
    expect(tag(html, 'account-password')).toContain('autoComplete="new-password"')
    expect(html).toContain('Your password needs')
    expect(html).toContain('8 characters or more')
    expect(html).not.toContain('data-met="true"')
    expect(html).toContain('Already have an account? Sign in')
  })

  it('sign up: marks each password rule as it is met', () => {
    const html = render({ mode: 'signUp', values: { email: '', password: 'abc1', code: '' } })
    expect(html).toMatch(/data-rule="lower" data-met="true"/)
    expect(html).toMatch(/data-rule="digit" data-met="true"/)
    expect(html).toMatch(/data-rule="upper" data-met="false"/)
    expect(html).toMatch(/data-rule="length" data-met="false"/)
    expect(render()).not.toContain('data-rule=')
  })

  it('confirm: only the code, the address it went to, and a resend button', () => {
    const html = render({ mode: 'confirm', values: { email: 'a@b.co', password: 'x', code: '' } })
    expect(html).toContain('Check your email')
    expect(html).toContain('a@b.co')
    expect(html).toContain('data-testid="account-code"')
    expect(tag(html, 'account-code')).toContain('autoComplete="one-time-code"')
    expect(html).toContain('data-testid="account-resend"')
    expect(html).not.toContain('data-testid="account-email"')
    expect(html).not.toContain('data-testid="account-google"')
  })

  it('forgot and reset: email first, then code and a new password', () => {
    const forgot = render({ mode: 'forgot' })
    expect(forgot).toContain('Reset your password')
    expect(forgot).toContain('data-testid="account-email"')
    const reset = render({ mode: 'reset', values: { email: 'a@b.co', password: '', code: '' } })
    expect(reset).toContain('Choose a new password')
    expect(reset).toContain('New password')
    expect(reset).toContain('data-testid="account-code"')
  })

  it('marks empty fields and words the error next to the field it belongs to', () => {
    const html = render({ missing: ['email', 'password'] })
    expect(html.match(/Fill in this field\./g)).toHaveLength(2)
    expect(html).toContain('aria-invalid="true"')
    const wrong = render({ error: 'BAD_CREDENTIALS', errorField: 'password' })
    expect(wrong).toContain('Wrong email or password.')
    expect(wrong).not.toContain('data-testid="account-error"')
  })

  it('shows a general error as an alert, and offers a new code when the code expired', () => {
    const html = render({ mode: 'confirm', error: 'NETWORK', offerResend: true })
    expect(html).toContain('role="alert"')
    expect(html).toContain('Cannot reach Engclaw')
    expect(html).toContain('data-testid="account-resend"')
  })

  it('busy disables the fields and the buttons; waiting for the browser offers Cancel', () => {
    const busy = render({ busy: true })
    expect(tag(busy, 'account-email')).toContain('disabled=""')
    expect(tag(busy, 'account-submit')).toContain('disabled=""')
    const waiting = render({ waitingForBrowser: true })
    expect(waiting).toContain('Finish signing in in your browser.')
    expect(waiting).toContain('Cancel')
    expect(waiting).not.toContain('data-testid="account-google"')
  })

  it('blocked: no secure storage or no configuration turns the form off and says why', () => {
    const html = render({ blocked: 'SECURE_STORAGE_UNAVAILABLE' })
    expect(html).toContain('cannot store sign-in details securely')
    expect(tag(html, 'account-submit')).toContain('disabled=""')
    expect(tag(html, 'account-google')).toContain('disabled=""')
    expect(tag(render({ googleAvailable: false }), 'account-google')).toContain('disabled=""')
  })

  it('has a translated message for every error code in English and Vietnamese', () => {
    for (const lng of ['en', 'vi'] as const) {
      const errors = (resources[lng]!.common as { account: { error: Record<string, string> } })
        .account.error
      // A cancelled sign-in shows nothing, and a timeout uses the "did not finish" message.
      for (const code of EngclawErrorCode.options.filter((c) => c !== 'CANCELLED')) {
        expect(errors[errorKeyOf(code)], `${lng} ${code}`).toBeTruthy()
      }
    }
  })
})

describe('account form logic', () => {
  it('flags empty or malformed fields per step without judging the password', () => {
    expect(missingFields('signIn', { email: '', password: '', code: '' })).toEqual([
      'email',
      'password',
    ])
    expect(missingFields('signIn', { email: 'a@b.co', password: 'x', code: '' })).toEqual([])
    expect(missingFields('signUp', { email: 'not-an-email', password: 'x', code: '' })).toEqual([
      'email',
    ])
    expect(missingFields('confirm', { email: 'a@b.co', password: 'x', code: '12345' })).toEqual([
      'code',
    ])
    expect(missingFields('confirm', { email: 'a@b.co', password: 'x', code: ' 123456 ' })).toEqual(
      [],
    )
    expect(missingFields('reset', { email: 'a@b.co', password: '', code: '123456' })).toEqual([
      'password',
    ])
    expect(missingFields('forgot', { email: 'a@b.co', password: '', code: '' })).toEqual([])
  })

  it('moves between steps after a success', () => {
    expect(outcomeOf('signUp', next('confirm'))).toEqual({ kind: 'move', mode: 'confirm' })
    expect(outcomeOf('forgot', next('reset'))).toEqual({ kind: 'move', mode: 'reset' })
    expect(outcomeOf('confirm', next('signed-in'))).toEqual({ kind: 'done' })
    expect(outcomeOf('reset', next('sign-in'))).toEqual({ kind: 'move', mode: 'signIn' })
  })

  it('sends an unconfirmed sign-in to the code step and offers a new code on an expired one', () => {
    expect(outcomeOf('signIn', fail('UNCONFIRMED'))).toMatchObject({
      kind: 'error',
      modeAfter: 'confirm',
      offerResend: true,
    })
    expect(outcomeOf('confirm', fail('CODE_EXPIRED'))).toMatchObject({ offerResend: true })
    expect(outcomeOf('signIn', fail('BAD_CREDENTIALS'))).toMatchObject({
      offerResend: false,
      modeAfter: undefined,
    })
  })

  it('words a timeout as a sign-in that did not finish', () => {
    expect(errorKeyOf('TIMEOUT')).toBe('DENIED')
    expect(errorKeyOf('NETWORK')).toBe('NETWORK')
  })

  it('attaches errors to the field they are about', () => {
    expect(fieldOfError('CODE_WRONG', 'confirm')).toBe('code')
    expect(fieldOfError('WEAK_PASSWORD', 'signUp')).toBe('password')
    expect(fieldOfError('USE_GOOGLE', 'signUp')).toBe('email')
    expect(fieldOfError('PLUS_EMAIL', 'signUp')).toBe('email')
    expect(fieldOfError('DISPOSABLE_EMAIL', 'signUp')).toBe('email')
    expect(fieldOfError('BAD_CREDENTIALS', 'signIn')).toBe('password')
    expect(fieldOfError('NETWORK', 'signIn')).toBeNull()
  })
})
