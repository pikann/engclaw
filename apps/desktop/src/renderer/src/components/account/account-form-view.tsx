import { useId, useState, type FormEvent, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, Eye, EyeOff, Loader2 } from 'lucide-react'
import type { EngclawErrorCode } from '@engclaw/ipc-contract'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { FormField } from '@/components/ui/provider-form'
import { cn } from '@/lib/utils'
import {
  FIELDS,
  PASSWORD_RULES,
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

const FIELD = 'bg-card h-10'
const WIDE = 'h-auto min-h-10 w-full py-2 whitespace-normal'
const LINK = 'h-auto min-h-6 p-0 whitespace-normal'

/** Google's mark, in Google's colours, as its sign-in guidelines ask. */
function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  )
}

/** What a new password needs, each part marked as it is met. */
function PasswordRules({ value }: { value: string }) {
  const { t } = useTranslation()
  return (
    <>
      <p>{t('account.rulesTitle')}</p>
      <ul className="mt-1.5 flex flex-wrap gap-1.5">
        {PASSWORD_RULES.map(([rule, test]) => {
          const met = test(value)
          return (
            <li
              key={rule}
              data-rule={rule}
              data-met={met}
              className={cn(
                'flex items-center gap-1 rounded-md px-2 py-0.5 transition-colors',
                met ? 'bg-success-soft text-success-soft-foreground' : 'bg-muted text-foreground',
              )}
            >
              {met && <Check aria-hidden="true" className="size-3 shrink-0" />}
              {t(`account.rule.${rule}`)}
              {met && <span className="sr-only"> ({t('account.met')})</span>}
            </li>
          )
        })}
      </ul>
    </>
  )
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
  const entry = p.mode === 'signIn' || p.mode === 'signUp'

  const submit = (e: FormEvent): void => {
    e.preventDefault()
    if (!disabled) p.onSubmit()
  }

  const fieldError = (f: FieldKey): string | undefined => {
    if (p.missing.includes(f)) return t('account.error.required')
    return p.error && p.errorField === f ? t(`account.error.${errorKeyOf(p.error)}`) : undefined
  }
  // An error that does not belong to a field is shown under the title.
  const generalError =
    p.blocked ?? (p.errorField === null || !fields.includes(p.errorField) ? p.error : null)

  return (
    <form
      onSubmit={submit}
      noValidate
      aria-labelledby={`${errorId}-title`}
      data-testid="account-form"
      data-mode={p.mode}
      className="mx-auto w-full max-w-sm space-y-4"
    >
      <div className="space-y-1 text-center">
        <h2 id={`${errorId}-title`} className="text-xl font-semibold text-balance">
          {t(TITLE[p.mode])}
        </h2>
        {p.mode === 'forgot' && (
          <p className="text-muted-foreground text-sm text-balance">{t('account.hintForgot')}</p>
        )}
        {p.mode === 'confirm' || p.mode === 'reset' ? (
          <p className="text-muted-foreground text-sm text-balance wrap-anywhere">
            {t('account.codeHint', { email: p.values.email })}
          </p>
        ) : null}
      </div>

      {generalError && (
        <p
          role="alert"
          data-testid="account-error"
          className="text-destructive-soft-foreground bg-destructive-soft rounded-md px-3 py-2 text-sm"
        >
          {t(`account.error.${errorKeyOf(generalError)}`)}
        </p>
      )}

      {entry && (
        <>
          {p.waitingForBrowser ? (
            <div
              className="bg-primary-soft flex min-h-10 flex-wrap items-center gap-2 rounded-md py-1 ps-3 pe-1"
              role="status"
              data-testid="account-waiting"
            >
              <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden="true" />
              <span className="min-w-0 flex-1 text-sm">{t('account.browserWaiting')}</span>
              <Button type="button" variant="outline" size="sm" onClick={p.onCancelGoogle}>
                {t('translator.cancel')}
              </Button>
            </div>
          ) : (
            <Button
              type="button"
              variant="outline"
              className={cn(WIDE, 'bg-card gap-3')}
              disabled={p.busy || p.blocked !== null || !p.googleAvailable}
              onClick={p.onGoogle}
              data-testid="account-google"
            >
              <GoogleMark />
              {t('account.google')}
            </Button>
          )}
          <p className="text-muted-foreground before:bg-border after:bg-border flex items-center gap-3 text-xs before:h-px before:flex-1 after:h-px after:flex-1">
            {t('account.or')}
          </p>
        </>
      )}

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
                  className={FIELD}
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
                  dir="ltr"
                  className="bg-card h-14 text-center text-2xl tracking-[0.4em] tabular-nums md:text-2xl"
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
            hint={newPassword ? <PasswordRules value={p.values.password} /> : undefined}
            error={err}
            aside={
              p.mode === 'signIn' ? (
                <Button
                  type="button"
                  variant="link"
                  className={LINK}
                  disabled={disabled}
                  onClick={() => p.onMode('forgot')}
                >
                  {t('account.forgot')}
                </Button>
              ) : undefined
            }
          >
            {(a) => (
              <div className="relative">
                <Input
                  {...a}
                  ref={i === 0 ? p.firstFieldRef : undefined}
                  type={showPassword ? 'text' : 'password'}
                  className={cn(FIELD, 'pe-11')}
                  name="password"
                  autoComplete={newPassword ? 'new-password' : 'current-password'}
                  value={p.values.password}
                  disabled={disabled}
                  onChange={(e) => p.onChange('password', e.target.value)}
                  data-testid="account-password"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="text-muted-foreground absolute end-1 top-1"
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

      <Button type="submit" className={WIDE} disabled={disabled} data-testid="account-submit">
        {p.busy && <Loader2 className="animate-spin" aria-hidden="true" />}
        {t(SUBMIT[p.mode])}
      </Button>

      <div className="flex flex-col items-center gap-2">
        {(p.mode === 'confirm' || p.offerResend) && (
          <Button
            type="button"
            variant="link"
            className={LINK}
            disabled={disabled}
            onClick={p.onResend}
            data-testid="account-resend"
          >
            {t('account.resendCode')}
          </Button>
        )}
        <Button
          type="button"
          variant="link"
          className={LINK}
          disabled={disabled}
          onClick={() => p.onMode(p.mode === 'signIn' ? 'signUp' : 'signIn')}
        >
          {p.mode === 'signIn'
            ? t('account.noAccount')
            : p.mode === 'signUp'
              ? t('account.haveAccount')
              : t('screens.onboarding.back')}
        </Button>
      </div>
    </form>
  )
}
