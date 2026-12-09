import { useId, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'

/**
 * Engclaw AI as the provider. Signed in: the "Use Engclaw AI" switch (on by default). Signed out:
 * what signing in gives and a Sign in action, which opens the account form in place.
 */
export function EngclawAiCardView({
  signedIn,
  on,
  email,
  onToggle,
  onSignIn,
  form,
}: {
  signedIn: boolean
  on: boolean
  email: string | null
  onToggle: (on: boolean) => void
  onSignIn: () => void
  /** The account form while it is open (signed out only). */
  form: ReactNode
}) {
  const { t } = useTranslation()
  const labelId = useId()
  return (
    <div
      className="border-border bg-card space-y-3 rounded-xl border p-4 shadow-xs"
      data-testid="llm-engclaw"
    >
      {signedIn ? (
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <h3 id={labelId} className="text-sm font-semibold">
              {t('settings.llm.engclaw.title')}
            </h3>
            <p className="text-muted-foreground text-xs">
              {t(on ? 'settings.llm.engclaw.on' : 'settings.llm.engclaw.off')}
            </p>
            {email && (
              <p className="text-muted-foreground text-xs">{t('account.signedInAs', { email })}</p>
            )}
          </div>
          <Switch
            data-testid="llm-engclaw-switch"
            aria-labelledby={labelId}
            checked={on}
            onCheckedChange={onToggle}
          />
        </div>
      ) : (
        <>
          <div className="space-y-1">
            <h3 className="text-sm font-semibold">{t('settings.llm.engclaw.heading')}</h3>
            <p className="text-muted-foreground text-xs">
              {t('settings.llm.engclaw.signedOutBody')}
            </p>
          </div>
          {form ?? (
            <Button variant="outline" onClick={onSignIn} data-testid="llm-engclaw-signin">
              {t('settings.llm.engclaw.signIn')}
            </Button>
          )}
        </>
      )}
    </div>
  )
}
