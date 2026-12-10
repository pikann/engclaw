import type { EngclawEntitlements } from '@engclaw/ipc-contract'

/** The plan the account view shows, read from the entitlements the server sent. */
export interface PlanView {
  planId: string
  /** `free`, `active` or `past_due`. */
  status: string
  /** The server sends the percent of the AI tokens used, never the counts. */
  tokens: { usedPercent: number; resetsAt: number | null } | null
  /** This plan's AI usage as a multiple of the free plan's; null when the server did not say. */
  timesFree: number | null
  /** Paid plans that give more than this one. */
  offers: { planId: string; timesFree: number }[]
  /** When the current period (or pass) ends, and whether it will renew. */
  periodEnd: number | null
  renews: boolean
  graceEndsAt: number | null
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const time = (v: unknown): number | null => {
  if (typeof v !== 'string') return null
  const t = Date.parse(v)
  return Number.isNaN(t) ? null : t
}

export function planOf(e: EngclawEntitlements): PlanView {
  const m = e.entitlements['ai.tokens']
  const metered = typeof m === 'object' && m !== null ? (m as Record<string, unknown>) : null
  const percent = metered ? num(metered['usedPercent']) : null
  const sub = e.subscription ?? {}
  const timesFree = metered ? num(metered['timesFree']) : null
  const pass = time(sub['passEndsAt'])
  return {
    planId: e.planId,
    status: e.status,
    tokens:
      percent !== null
        ? {
            usedPercent: Math.min(100, Math.max(0, Math.round(percent))),
            resetsAt: time(metered?.['resetsAt']),
          }
        : null,
    timesFree,
    offers: (e.offers ?? []).flatMap((o) => {
      const times = num(o['timesFree'])
      return typeof o['planId'] === 'string' && times !== null && times > (timesFree ?? 1)
        ? [{ planId: o['planId'], timesFree: times }]
        : []
    }),
    periodEnd: pass ?? time(sub['currentPeriodEnd']),
    // A pass ends; a subscription renews unless it was cancelled.
    renews:
      pass === null && sub['cancelAtPeriodEnd'] !== true && time(sub['currentPeriodEnd']) !== null,
    graceEndsAt: time(sub['graceEndsAt']),
  }
}

export type UsageLevel = 'ok' | 'low' | 'empty'

/** Out of tokens at 100% used; "low" from 90%. */
export function usageLevel(t: NonNullable<PlanView['tokens']>): UsageLevel {
  if (t.usedPercent >= 100) return 'empty'
  return t.usedPercent >= 90 ? 'low' : 'ok'
}
