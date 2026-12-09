import { useId, useState, type FormEvent, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { Eye, EyeOff, Loader2 } from 'lucide-react'
import type { EngclawErrorCode } from '@engclaw/ipc-contract'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { FormField } from '@/components/ui/provider-form'
import {
  FIELDS,
  errorKeyOf,
  type AccountMode,
  type AccountValues,
  type FieldKey,
} from './account-form-state'

const TITLE: Record<AccountMode, string> = {
  signIn: 'account.titleSignIn',
  signUp: 'account.titleSignUp',
  confirm: 'account.titleConfirm',
  forgot: 'account.titleForgot',
  reset: 'account.titleReset',
}
const SUBMIT: Record<AccountMode, string> = {
  signIn: 'account.signIn',
  signUp: 'account.signUp',
  confirm: 'account.confirm',
  forgot: 'account.sendCode',
  reset: 'account.setPassword',
}

export interface AccountFormViewProps {
  mode: AccountMode
  values: AccountValues
  onChange: (field: FieldKey, value: string) => void
  onSubmit: () => void
  onMode: (mode: AccountMode) => void
  onResend: () => void
  onGoogle: () => void
  onCancelGoogle: () => void
  busy: boolean
  /** Google sign-in is waiting for the browser. */
  waitingForBrowser: boolean
  /** The error to show, and the field it belongs to. */
  error: EngclawErrorCode | null
  errorField: FieldKey | null
  /** Fields left empty or malformed on submit. */
  missing: readonly FieldKey[]
  offerResend: boolean
  /** The step's first field gets focus when the step changes. */
  firstFieldRef?: RefObject<HTMLInputElement | null>
  /** Google needs the browser flow to be configured. */
  googleAvailable: boolean
  /** Shown when the whole form cannot work (no secure storage, not configured). */
  blocked: EngclawErrorCode | null
}

/** The account form: one step at a time, presentational so each state can be rendered and tested. */
export function AccountFormView(p: AccountFormViewProps) {
  const { t } = useTranslation()
  const [showPassword, setShowPassword] = useState(false)
  const errorId = useId()
  const fields = FIELDS[p.mode]
  const newPassword = p.mode === 'signUp' || p.mode === 'reset'
  const disabled = p.busy || p.blocked !== null || p.waitingForBrowser

  const submit = (e: FormEvent): void => {
    e.preventDefault()
    if (!disabled) p.onSubmit()
  }

  const fieldError = (f: FieldKey): string | undefined => {
    if (p.missing.includes(f)) return t('account.error.required')
    return p.error && p.errorField === f ? t(`account.error.${errorKeyOf(p.error)}`) : undefined
  }
  // An error that does not belong to a field is shown above the buttons.
  const generalError =
    p.blocked ?? (p.errorField === null || !fields.includes(p.errorField) ? p.error : null)

  return (
    <form
      onSubmit={submit}
      noValidate
      aria-labelledby={`${errorId}-title`}
      data-testid="account-form"
      data-mode={p.mode}
      className="max-w-sm space-y-4"
    >
      <h2 id={`${errorId}-title`} className="text-lg font-semibold">
        {t(TITLE[p.mode])}
      </h2>
      {p.mode === 'forgot' && (
        <p className="text-muted-foreground text-sm">{t('account.hintForgot')}</p>
      )}
      {p.mode === 'confirm' || p.mode === 'reset' ? (
        <p className="text-muted-foreground text-sm">
          {t('account.codeHint', { email: p.values.email })}
        </p>
      ) : null}

      {fields.map((f, i) => {
        const err = fieldError(f)
        if (f === 'email') {
          return (
            <FormField key={f} label={t('account.email')} error={err}>
              {(a) => (
                <Input
                  {...a}
                  ref={i === 0 ? p.firstFieldRef : undefined}
                  type="email"
                  name="email"
                  autoComplete="username"
                  value={p.values.email}
                  disabled={disabled}
                  onChange={(e) => p.onChange('email', e.target.value)}
                  data-testid="account-email"
                />
              )}
            </FormField>
          )
        }
        if (f === 'code') {
          return (
            <FormField key={f} label={t('account.code')} error={err}>
              {(a) => (
                <Input
                  {...a}
                  ref={i === 0 ? p.firstFieldRef : undefined}
                  inputMode="numeric"
                  name="code"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={p.values.code}
                  disabled={disabled}
                  onChange={(e) => p.onChange('code', e.target.value.replace(/\D/g, ''))}
                  data-testid="account-code"
                />
              )}
            </FormField>
          )
        }
        return (
          <FormField
            key={f}
            label={t(
              newPassword && p.mode === 'reset' ? 'account.newPassword' : 'account.password',
            )}
            hint={newPassword ? t('account.passwordHint') : undefined}
            error={err}
          >
            {(a) => (
              <div className="flex gap-2">
                <Input
                  {...a}
                  ref={i === 0 ? p.firstFieldRef : undefined}
                  type={showPassword ? 'text' : 'password'}
                  name="password"
                  autoComplete={newPassword ? 'new-password' : 'current-password'}
                  value={p.values.password}
                  disabled={disabled}
                  onChange={(e) => p.onChange('password', e.target.value)}
                  data-testid="account-password"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label={t('account.showPassword')}
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword((v) => !v)}
                >
                  {showPassword ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
                </Button>
              </div>
            )}
          </FormField>
        )
      })}

      {generalError && (
        <p
          role="alert"
          data-testid="account-error"
          className="text-destructive-soft-foreground bg-destructive-soft rounded px-2 py-1 text-sm"
        >
          {t(`account.error.${errorKeyOf(generalError)}`)}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={disabled} data-testid="account-submit">
          {p.busy && <Loader2 className="animate-spin" aria-hidden="true" />}
          {t(SUBMIT[p.mode])}
        </Button>
        {(p.mode === 'confirm' || p.offerResend) && (
          <Button
            type="button"
            variant="ghost"
            disabled={disabled}
            onClick={p.onResend}
            data-testid="account-resend"
          >
            {t('account.resendCode')}
          </Button>
        )}
        {p.mode === 'signIn' && (
          <Button
            type="button"
            variant="link"
            disabled={disabled}
            onClick={() => p.onMode('forgot')}
          >
            {t('account.forgot')}
          </Button>
        )}
      </div>

      {(p.mode === 'signIn' || p.mode === 'signUp') && (
        <>
          <div className="text-muted-foreground flex items-center gap-3 text-xs" aria-hidden="true">
            <span className="bg-border h-px flex-1" />
          </div>
          {p.waitingForBrowser ? (
            <div
              className="flex flex-wrap items-center gap-2"
              role="status"
              data-testid="account-waiting"
            >
              <Loader2 className="animate-spin" aria-hidden="true" />
              <span className="text-sm">{t('account.browserWaiting')}</span>
              <Button type="button" variant="outline" size="sm" onClick={p.onCancelGoogle}>
                {t('translator.cancel')}
              </Button>
            </div>
          ) : (
            <Button
              type="button"
              variant="outline"
              className="w-full"
              disabled={p.busy || p.blocked !== null || !p.googleAvailable}
              onClick={p.onGoogle}
              data-testid="account-google"
            >
              {t('account.google')}
            </Button>
          )}
        </>
      )}

      <div>
        {p.mode === 'signIn' && (
          <Button
            type="button"
            variant="link"
            className="px-0"
            disabled={disabled}
            onClick={() => p.onMode('signUp')}
          >
            {t('account.noAccount')}
          </Button>
        )}
        {p.mode !== 'signIn' && (
          <Button
            type="button"
            variant="link"
            className="px-0"
            disabled={disabled}
            onClick={() => p.onMode('signIn')}
          >
            {p.mode === 'signUp' ? t('account.haveAccount') : t('screens.onboarding.back')}
          </Button>
        )}
      </div>
    </form>
  )
}
