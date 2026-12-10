import { useTranslation } from 'react-i18next'
import { AlertTriangle } from 'lucide-react'
import type { EngclawEntitlements } from '@engclaw/ipc-contract'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { siteUrl } from '@/lib/engclaw-site'
import { planOf, usageLevel } from './plan-state'

const date = (ms: number, locale: string): string =>
  new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(ms)

/**
 * The account's plan: its name, what is left of the monthly AI tokens, when that resets or the plan ends, a notice
 * when the allowance is used up or a payment failed, and the two ways to the website.
 */
export function PlanCardView({
  entitlements,
  onUpgrade,
  onManage,
}: {
  entitlements: EngclawEntitlements
  onUpgrade: () => void
  onManage: () => void
}) {
  const { t, i18n } = useTranslation()
  const plan = planOf(entitlements)
  const locale = i18n.language
  const level = plan.tokens ? usageLevel(plan.tokens) : 'ok'
  const nameOf = (id: string): string =>
    t(`account.planName.${id}`, { defaultValue: id.charAt(0).toUpperCase() + id.slice(1) })
  const name = nameOf(plan.planId)
  const times = (n: number): string =>
    t('account.timesFree', { times: new Intl.NumberFormat(locale).format(n) })
  const canUpgrade = plan.planId !== 'pro'
  const notice =
    plan.status === 'past_due'
      ? t('account.pastDue', {
          date: plan.graceEndsAt ? date(plan.graceEndsAt, locale) : '',
        })
      : level === 'empty'
        ? t('account.usage.empty', {
            date: plan.tokens?.resetsAt ? date(plan.tokens.resetsAt, locale) : '',
          })
        : level === 'low'
          ? t('account.usage.low')
          : null
  const percent = plan.tokens?.usedPercent ?? 0
  const usedText = t('account.usage.used', { percent })
  return (
    <div
      className="space-y-3"
      data-testid="account-plan"
      data-level={level}
      data-status={plan.status}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-lg font-semibold" data-testid="account-plan-name">
          {name}
        </p>
        {plan.periodEnd !== null && (
          <p className="text-muted-foreground text-xs" data-testid="account-plan-period">
            {t(plan.renews ? 'account.renews' : 'account.ends', {
              date: date(plan.periodEnd, locale),
            })}
          </p>
        )}
      </div>
      {plan.timesFree !== null && plan.timesFree > 1 && (
        <p className="text-muted-foreground text-sm" data-testid="account-plan-times">
          {times(plan.timesFree)}
        </p>
      )}
      {plan.tokens && (
        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between gap-2 text-xs">
            <span className="font-medium">{t('account.usage.title')}</span>
            <span className="text-muted-foreground" data-testid="account-usage-left">
              {usedText}
            </span>
          </div>
          <Progress
            value={percent}
            aria-label={t('account.usage.title')}
            aria-valuetext={usedText}
            className={level === 'ok' ? undefined : 'bg-warning/30'}
          />
          {plan.tokens.resetsAt !== null && (
            <p className="text-muted-foreground text-xs">
              {t('account.usage.resets', { date: date(plan.tokens.resetsAt, locale) })}
            </p>
          )}
        </div>
      )}
      {notice && (
        <p
          role="status"
          className="bg-warning-soft text-warning-soft-foreground flex items-start gap-2 rounded-md px-3 py-2 text-sm"
          data-testid="account-plan-notice"
        >
          <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          {notice}
        </p>
      )}
      {canUpgrade && plan.status !== 'past_due' && plan.offers.length > 0 && (
        <ul className="text-sm" data-testid="account-offers">
          {plan.offers.map((offer) => (
            <li key={offer.planId}>
              <span className="font-medium">{nameOf(offer.planId)}</span>
              {' · '}
              {times(offer.timesFree)}
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        {canUpgrade && plan.status !== 'past_due' && (
          <Button onClick={onUpgrade} data-testid="account-upgrade">
            {t('account.upgrade')}
          </Button>
        )}
        <Button variant="outline" onClick={onManage} data-testid="account-manage">
          {t('account.manage')}
        </Button>
      </div>
    </div>
  )
}

/** The card with its buttons opening the website, in the language of the app. */
export function PlanCard({ entitlements }: { entitlements: EngclawEntitlements }) {
  const { i18n } = useTranslation()
  const open = (page: 'account' | 'pricing'): void =>
    void window.engclaw.app.openExternal({ url: siteUrl(page, i18n.language) })
  return (
    <PlanCardView
      entitlements={entitlements}
      onUpgrade={() => open('pricing')}
      onManage={() => open('account')}
    />
  )
}
