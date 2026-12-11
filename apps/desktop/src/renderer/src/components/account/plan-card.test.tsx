import { renderToStaticMarkup } from 'react-dom/server'
import { createInstance } from 'i18next'
import { I18nextProvider, initReactI18next } from 'react-i18next'
import { beforeAll, describe, expect, it } from 'vitest'
import { i18nOptions } from '@engclaw/i18n'
import type { EngclawEntitlements } from '@engclaw/ipc-contract'
import { siteUrl } from '@/lib/engclaw-site'
import { PlanCardView } from './plan-card'
import { MemoryRouter } from 'react-router'
import { UsageFooterStatus } from './usage-footer'
import { planOf, usageLevel } from './plan-state'

let i18n: ReturnType<typeof createInstance>
beforeAll(async () => {
  i18n = createInstance()
  await i18n.use(initReactI18next).init({ ...i18nOptions, ns: [...i18nOptions.ns], lng: 'en' })
})

const grant = (over: Partial<EngclawEntitlements> = {}, percent = 20): EngclawEntitlements => ({
  planId: 'free',
  status: 'free',
  entitlements: {
    'ai.tokens': {
      type: 'metered',
      usedPercent: percent,
      resetsAt: '2026-12-31T00:00:00Z',
    },
  },
  ...over,
})
const render = (e: EngclawEntitlements): string =>
  renderToStaticMarkup(
    <I18nextProvider i18n={i18n}>
      <PlanCardView entitlements={e} onUpgrade={() => {}} onManage={() => {}} />
    </I18nextProvider>,
  )
const tag = (html: string, id: string): string =>
  new RegExp(`<[a-z]+[^>]*data-testid="${id}"[^>]*>`).exec(html)?.[0] ?? ''

describe('PlanCardView', () => {
  it('free plan: name, percent used, reset date, Upgrade and Manage account', () => {
    const html = render(grant())
    expect(html).toContain('data-testid="account-plan-name"')
    expect(html).toContain('>Free<')
    expect(html).toContain('20% used')
    // The token counts stay private.
    expect(html).not.toMatch(/50K|50,000|40K|40,000|10,000/)
    expect(html).toContain('Resets')
    expect(html).toContain('data-testid="account-upgrade"')
    expect(html).toContain('data-testid="account-manage"')
    expect(html).toContain('data-level="ok"')
    expect(html).not.toContain('data-testid="account-plan-notice"')
  })

  it('the usage bar is a labelled progress with the same words as its text', () => {
    const html = render(grant())
    expect(html).toMatch(/role="progressbar"[^>]*aria-label="AI usage this month"/)
    expect(html).toContain('aria-valuetext="20% used"')
  })

  it('running low: a notice, still usable', () => {
    const html = render(grant({}, 94))
    expect(html).toContain('data-level="low"')
    expect(html).toContain('running low')
  })

  it('out of tokens: says so, offers Upgrade, and tells when it resets', () => {
    const html = render(grant({}, 100))
    expect(html).toContain('data-level="empty"')
    expect(html).toContain('used all your AI tokens')
    expect(html).toContain('data-testid="account-upgrade"')
    expect(html).toContain('Resets')
    expect(html).toMatch(/role="status"/)
  })

  it('payment failed: a notice and Manage account, no Upgrade', () => {
    const html = render(grant({ planId: 'plus', status: 'past_due' }))
    expect(html).toContain('last payment did not go through')
    expect(html).toContain('data-status="past_due"')
    expect(html).not.toContain('data-testid="account-upgrade"')
    expect(html).toContain('data-testid="account-manage"')
  })

  it('payment failed: never says it renews, and gives the date the grace period ends', () => {
    const html = render(
      grant({
        planId: 'plus',
        status: 'past_due',
        subscription: {
          currentPeriodEnd: '2027-01-15T00:00:00Z',
          graceEndsAt: '2026-12-20T00:00:00Z',
        },
      }),
    )
    expect(html).not.toContain('Renews')
    expect(html).toMatch(/Ends Dec (19|20), 2026/)
  })

  it('a subscription renews, a cancelled one and a pass end; the top plan has no Upgrade', () => {
    const renewing = render(
      grant({
        planId: 'pro',
        status: 'active',
        subscription: { currentPeriodEnd: '2027-01-15T00:00:00Z' },
      }),
    )
    expect(tag(renewing, 'account-plan-period')).toBeTruthy()
    expect(renewing).toContain('Renews')
    expect(renewing).not.toContain('data-testid="account-upgrade"')
    expect(
      render(
        grant({
          planId: 'plus',
          status: 'active',
          subscription: { currentPeriodEnd: '2027-01-15T00:00:00Z', cancelAtPeriodEnd: true },
        }),
      ),
    ).toContain('Ends')
    expect(
      render(
        grant({
          planId: 'plus',
          status: 'active',
          subscription: { kind: 'pass', passEndsAt: '2027-02-01T00:00:00Z' },
        }),
      ),
    ).toContain('Ends')
  })

  it('a grant without the token meter still shows the plan and the buttons', () => {
    const html = render({ planId: 'free', status: 'free', entitlements: {} })
    expect(html).toContain('data-testid="account-plan-name"')
    expect(html).toContain('>Free<')
    expect(html).not.toContain('progressbar')
    expect(html).toContain('data-testid="account-manage"')
  })

  it('every control is a real button', () => {
    const html = render(grant())
    for (const id of ['account-upgrade', 'account-manage'])
      expect(tag(html, id)).toMatch(/^<button/)
  })
})

describe('how many times the free plan', () => {
  const of = (planId: string, timesFree: number): EngclawEntitlements =>
    grant({
      planId,
      entitlements: { 'ai.tokens': { type: 'metered', usedPercent: 20, timesFree } },
    })

  it('free: only the Upgrade button, no list of plans', () => {
    const html = render(of('free', 1))
    expect(tag(html, 'account-upgrade')).not.toBe('')
    expect(html).not.toContain('×')
    expect(html).not.toMatch(/Plus|Pro</)
  })

  it('paid: says its own multiple', () => {
    expect(render(of('plus', 32))).toContain('32× the AI usage of the Free plan')
  })
})

describe('UsageFooterStatus', () => {
  const foot = (e: EngclawEntitlements | null): string =>
    renderToStaticMarkup(
      <I18nextProvider i18n={i18n}>
        <MemoryRouter>
          <UsageFooterStatus entitlements={e} />
        </MemoryRouter>
      </I18nextProvider>,
    )

  it('shows nothing without a token meter or an account', () => {
    expect(foot(null)).toBe('')
    expect(foot({ planId: 'free', status: 'free', entitlements: {} })).toBe('')
  })

  it('shows a ring with the percent used, at the right end, and warns when low or used up', () => {
    const ok = foot(grant())
    expect(ok).toContain('aria-label="AI usage this month: 20% used"')
    expect(ok).toContain('aria-haspopup="dialog"')
    // The link to the details is in the popup, so a click on the ring does not leave the page.
    expect(ok).not.toContain('href=')
    expect(ok).not.toMatch(/50K|40K|tokens left/)
    expect(ok).toContain('ms-auto')
    expect(ok).toContain('data-level="ok"')
    expect(foot(grant({}, 94))).toContain('data-level="low"')
    expect(foot(grant({}, 100))).toContain('data-percent="100"')
  })
})

describe('plan state and links', () => {
  it('reads the usage and the dates, ignoring what is malformed', () => {
    const p = planOf(grant({ subscription: { currentPeriodEnd: 'not a date' } }))
    expect(p.tokens).toEqual({ usedPercent: 20, resetsAt: Date.parse('2026-12-31T00:00:00Z') })
    expect(p.periodEnd).toBeNull()
    expect(
      planOf({ planId: 'free', status: 'free', entitlements: { 'ai.tokens': 'x' } }).tokens,
    ).toBeNull()
  })

  it('judges the level of use', () => {
    const t = (usedPercent: number) => ({ usedPercent, resetsAt: null })
    expect([usageLevel(t(0)), usageLevel(t(90)), usageLevel(t(100))]).toEqual([
      'ok',
      'low',
      'empty',
    ])
  })

  it('opens the website in the language of the app', () => {
    expect(siteUrl('account', 'en')).toBe('https://www.engclaw.org/account')
    expect(siteUrl('pricing', 'vi')).toBe('https://www.engclaw.org/vi/pricing')
    expect(siteUrl('account', 'pt-BR')).toBe('https://www.engclaw.org/pt-br/account')
  })
})
