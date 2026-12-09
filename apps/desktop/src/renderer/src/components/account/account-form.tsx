import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { EngclawErrorCode, EngclawFlowResult, EngclawStatus } from '@engclaw/ipc-contract'
import { Button } from '@/components/ui/button'
import { notifyLlmChanged } from '@/lib/llm-events'
import { SyncPanel } from '@/components/sync/sync-panel'
import { AccountFormView } from './account-form-view'
import {
  fieldOfError,
  missingFields,
  outcomeOf,
  type AccountMode,
  type AccountValues,
  type FieldKey,
} from './account-form-state'

const EMPTY: AccountValues = { email: '', password: '', code: '' }

/**
 * Sign in, create an account, confirm by emailed code, reset a password, or continue with Google.
 * Email and password go to the main process once per step and are not kept anywhere else.
 */
export function AccountForm({
  status,
  onStatus,
  onSignedIn,
  focusOnMount = true,
}: {
  status: EngclawStatus
  onStatus: (s: EngclawStatus) => void
  onSignedIn?: () => void
  /** False where the page heading should keep the focus on entry (setup). */
  focusOnMount?: boolean
}) {
  const [mode, setMode] = useState<AccountMode>('signIn')
  const [values, setValues] = useState<AccountValues>(EMPTY)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<EngclawErrorCode | null>(null)
  const [errorField, setErrorField] = useState<FieldKey | null>(null)
  const [missing, setMissing] = useState<FieldKey[]>([])
  const [offerResend, setOfferResend] = useState(false)
  const [waiting, setWaiting] = useState(false)
  const firstField = useRef<HTMLInputElement>(null)
  const api = window.engclaw.engclaw

  // The first field of a new step gets focus, so keyboard and screen reader users start there.
  const entered = useRef(false)
  useEffect(() => {
    if (entered.current || focusOnMount) firstField.current?.focus()
    entered.current = true
  }, [mode, focusOnMount])

  const blocked: EngclawErrorCode | null = !status.configured
    ? 'NOT_CONFIGURED'
    : !status.secureStorage
      ? 'SECURE_STORAGE_UNAVAILABLE'
      : null

  const show = useCallback((code: EngclawErrorCode | null, m: AccountMode, resend = false) => {
    setError(code)
    setErrorField(code ? fieldOfError(code, m) : null)
    setOfferResend(resend)
  }, [])

  const run = useCallback(
    async (m: AccountMode, call: () => Promise<EngclawFlowResult>) => {
      setBusy(true)
      show(null, m)
      try {
        const res = await call()
        onStatus(res.status)
        const out = outcomeOf(m, res)
        if (out.kind === 'done') {
          setValues(EMPTY)
          onSignedIn?.()
        } else if (out.kind === 'move') {
          setMode(out.mode)
          setValues((v) => ({ ...v, code: '', password: out.mode === 'signIn' ? '' : v.password }))
        } else {
          show(out.code, m, out.offerResend)
          if (out.modeAfter) {
            // Not confirmed yet: go to the code step and send one.
            setMode(out.modeAfter)
            setError(null)
            setErrorField(null)
            const sent = await api.resendCode({ email: values.email.trim() })
            onStatus(sent.status)
            if (!sent.ok) show(sent.code, out.modeAfter, true)
          }
        }
      } catch {
        show('SERVER', m)
      } finally {
        setBusy(false)
      }
    },
    [api, onSignedIn, onStatus, show, values.email],
  )

  const submit = (): void => {
    const bad = missingFields(mode, values)
    setMissing(bad)
    if (bad.length > 0) return
    const email = values.email.trim()
    const code = values.code.trim()
    if (mode === 'signIn')
      void run(mode, () => api.signInPassword({ email, password: values.password }))
    else if (mode === 'signUp')
      void run(mode, () => api.signUp({ email, password: values.password }))
    else if (mode === 'confirm')
      void run(mode, () => api.confirmSignUp({ email, code, password: values.password }))
    else if (mode === 'forgot') void run(mode, () => api.forgotPassword({ email }))
    else void run(mode, () => api.resetPassword({ email, code, password: values.password }))
  }

  const google = async (): Promise<void> => {
    setWaiting(true)
    show(null, mode)
    try {
      const res = await api.signIn()
      onStatus(res.status)
      if (res.ok) onSignedIn?.()
      // A cancelled browser sign-in is the person's own choice: no error.
      else if (res.code !== 'CANCELLED') show(res.code, mode)
    } catch {
      show('SERVER', mode)
    } finally {
      setWaiting(false)
    }
  }

  return (
    <AccountFormView
      mode={mode}
      values={values}
      onChange={(f, v) => {
        setValues((x) => ({ ...x, [f]: v }))
        setMissing((m) => m.filter((k) => k !== f))
      }}
      onSubmit={submit}
      onMode={(m) => {
        setMode(m)
        setMissing([])
        show(null, m)
        setValues((v) => ({ ...v, code: '', password: m === 'forgot' ? '' : v.password }))
      }}
      onResend={() =>
        void run(mode, () =>
          // The reset step asks for a new password code; only the sign-up step resends a confirmation.
          mode === 'reset'
            ? api.forgotPassword({ email: values.email.trim() })
            : api.resendCode({ email: values.email.trim() }),
        )
      }
      onGoogle={() => void google()}
      onCancelGoogle={() => void api.cancelSignIn().then(onStatus)}
      busy={busy}
      waitingForBrowser={waiting}
      error={error}
      errorField={errorField}
      missing={missing}
      offerResend={offerResend}
      firstFieldRef={firstField}
      googleAvailable={status.configured}
      blocked={blocked}
    />
  )
}

/** The signed-in state of the account: who, plan, and Sign out. */
export function SignedInCard({
  status,
  onStatus,
}: {
  status: EngclawStatus
  onStatus: (s: EngclawStatus) => void
}) {
  const { t } = useTranslation()
  return (
    <div className="space-y-3" data-testid="account-signed-in">
      <p className="text-sm font-medium">
        {t('account.signedInAs', { email: status.email ?? '' })}
      </p>
      {status.entitlements && (
        <p className="text-muted-foreground text-sm">
          {t('account.plan', { plan: status.entitlements.planId })}
        </p>
      )}
      <Button
        variant="outline"
        onClick={() => void window.engclaw.engclaw.signOut().then(onStatus)}
        data-testid="account-signout"
      >
        {t('account.signOut')}
      </Button>
      <p className="text-muted-foreground text-xs">{t('account.signOutHint')}</p>
    </div>
  )
}

/** Settings → Account: the form when signed out, the account when signed in. */
export function AccountPanel() {
  const { t } = useTranslation()
  const [status, setStatus] = useState<EngclawStatus | null>(null)
  useEffect(() => {
    void window.engclaw.engclaw.status().then(setStatus)
  }, [])
  // Signing in or out changes which provider the AI features use.
  const update = (s: EngclawStatus): void => {
    setStatus(s)
    notifyLlmChanged()
    // Signed in means syncing: the join starts at once (a backup of this computer's data is made first).
    if (s.state === 'signed-in') void window.engclaw.sync.join()
  }
  if (!status) return null
  return (
    <div className="space-y-4">
      <p className="text-muted-foreground text-sm">{t('account.intro')}</p>
      {status.state === 'signed-in' ? (
        <>
          <SignedInCard status={status} onStatus={update} />
          <section aria-labelledby="sync-heading" className="space-y-3 pt-2">
            <h3 id="sync-heading" className="text-base font-semibold">
              {t('sync.title')}
            </h3>
            <SyncPanel />
          </section>
        </>
      ) : (
        <AccountForm status={status} onStatus={update} />
      )}
    </div>
  )
}
