import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import type { EngclawEntitlements } from '@engclaw/ipc-contract'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Progress } from '@/components/ui/progress'
import { refreshPlan } from '@/lib/use-engclaw-status'
import { cn } from '@/lib/utils'
import { planOf, usageLevel } from './plan-state'

const R = 6
const C = 2 * Math.PI * R

/**
 * The footer's AI usage, at its right end: a small ring that fills as the month's tokens are used. Clicking it
 * opens a popup with the percent used, when it resets and a link to the details in Settings → Account. Only the
 * percent is ever shown, never token counts. Nothing while signed out or when the plan has no token meter.
 */
export function UsageFooterStatus({ entitlements }: { entitlements: EngclawEntitlements | null }) {
  const { t, i18n } = useTranslation()
  const [open, setOpen] = useState(false)
  const tokens = entitlements ? planOf(entitlements).tokens : null
  if (!tokens) return null
  const level = usageLevel(tokens)
  const percent = tokens.usedPercent
  const used = t('account.usage.used', { percent })
  const label = `${t('account.usage.title')}: ${used}`
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        // Someone looking at the number gets a fresh one.
        if (next) refreshPlan()
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          className="ms-auto flex items-center rounded-full p-0.5 hover:opacity-80"
          data-testid="footer-usage"
          data-level={level}
          data-percent={percent}
          aria-label={label}
          title={label}
        >
          <svg viewBox="0 0 16 16" className="size-4 -rotate-90" aria-hidden="true">
            <circle cx="8" cy="8" r={R} fill="none" strokeWidth="2.5" className="stroke-muted" />
            <circle
              cx="8"
              cy="8"
              r={R}
              fill="none"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeDasharray={C}
              strokeDashoffset={C * (1 - percent / 100)}
              className={cn(level === 'ok' ? 'stroke-primary' : 'stroke-warning')}
            />
          </svg>
        </button>
      </PopoverTrigger>
      <PopoverContent data-testid="footer-usage-popup" className="space-y-3">
        <div className="flex items-baseline justify-between gap-2 text-sm">
          <span className="font-medium">{t('account.usage.title')}</span>
          <span className="text-muted-foreground">{used}</span>
        </div>
        <Progress
          value={percent}
          aria-label={t('account.usage.title')}
          aria-valuetext={used}
          className={level === 'ok' ? undefined : 'bg-warning/30'}
        />
        {tokens.resetsAt !== null && (
          <p className="text-muted-foreground text-xs">
            {t('account.usage.resets', {
              date: new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium' }).format(
                tokens.resetsAt,
              ),
            })}
          </p>
        )}
        <Link
          to="/settings?tab=account"
          onClick={() => setOpen(false)}
          className="text-primary text-sm font-medium underline-offset-2 hover:underline"
          data-testid="footer-usage-details"
        >
          {t('account.usage.details')}
        </Link>
      </PopoverContent>
    </Popover>
  )
}
