import { Check } from 'lucide-react'
import { useEffect, useId, useRef, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { OnboardingStepId } from '@engclaw/ipc-contract'
import { Button } from '@/components/ui/button'
import { LogoLockup } from '@/components/ui/logo'
import { cn } from '@/lib/utils'

/**
 * Full-window setup frame: no sidebar, the step indicator of a chapter header, a centred column
 * that scrolls on its own and a footer that stays in view.
 */
export function OnboardingFrame({
  steps,
  at,
  title,
  body,
  back,
  onBack,
  actions,
  dir,
  live,
  children,
}: {
  steps: readonly OnboardingStepId[]
  /** Current step, or `done` after the last one. */
  at: OnboardingStepId | 'done'
  title: string
  body?: string
  back?: boolean
  onBack?: () => void
  actions: ReactNode
  dir?: 'ltr' | 'rtl'
  /**
   * The real flow rather than a gallery frame: the title is the page heading and takes focus
   * when the step changes, so keyboard and screen reader users start there.
   */
  live?: boolean
  children: ReactNode
}) {
  const { t } = useTranslation()
  const headingId = useId()
  const heading = useRef<HTMLHeadingElement>(null)
  const index = at === 'done' ? steps.length : steps.indexOf(at)
  const Heading = live ? 'h1' : 'h3'
  useEffect(() => {
    if (live) heading.current?.focus()
  }, [live, at])
  return (
    <div dir={dir} className="bg-background text-foreground flex h-full flex-col">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b px-6 py-3">
        <LogoLockup size="sm" />
        <ol aria-label={t('screens.onboarding.steps')} className="flex flex-wrap gap-1 text-sm">
          {steps.map((s, i) => (
            <li
              key={s}
              aria-current={i === index ? 'step' : undefined}
              data-testid={live ? `onboarding-step-${s}` : undefined}
              className={cn(
                'flex items-center gap-1 rounded-full px-2.5 py-0.5',
                i === index ? 'bg-primary-soft font-medium' : 'text-muted-foreground',
              )}
            >
              {i < index && <Check aria-hidden="true" className="text-success size-3.5" />}
              {t(`screens.onboarding.step.${s}`)}
            </li>
          ))}
        </ol>
      </header>
      <div
        role="region"
        aria-labelledby={headingId}
        tabIndex={0}
        className="focus-visible:ring-ring/50 min-h-0 flex-1 overflow-auto outline-none focus-visible:ring-[3px] focus-visible:ring-inset"
        data-testid="onboarding-scroll"
      >
        <div className="mx-auto w-full max-w-2xl space-y-4 p-6">
          <div className="space-y-1">
            <Heading
              id={headingId}
              ref={heading}
              tabIndex={live ? -1 : undefined}
              // It takes focus only so that reading starts here; it is not a control.
              className="text-xl font-semibold focus-visible:outline-none!"
            >
              {title}
            </Heading>
            {body && <p className="text-muted-foreground text-sm">{body}</p>}
          </div>
          {children}
        </div>
      </div>
      <footer className="shrink-0 border-t px-6 py-3">
        <div className="mx-auto flex w-full max-w-2xl flex-wrap items-center justify-between gap-2">
          <div>
            {back && (
              <Button
                variant="ghost"
                data-testid={live ? 'onboarding-back' : undefined}
                onClick={onBack}
              >
                {t('screens.onboarding.back')}
              </Button>
            )}
          </div>
          <div className="flex flex-wrap justify-end gap-2">{actions}</div>
        </div>
      </footer>
    </div>
  )
}
