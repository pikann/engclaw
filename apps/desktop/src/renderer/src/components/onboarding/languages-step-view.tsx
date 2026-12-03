import { Check, Search } from 'lucide-react'
import { useEffect, useId, useRef, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { localeDir, localeName, searchLocales, type Locale } from '@engclaw/i18n'
import type { LearningLanguage, OnboardingStepId } from '@engclaw/ipc-contract'
import { OnboardingFrame } from '@/components/onboarding/onboarding-frame'
import { Input } from '@/components/ui/input'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { cn } from '@/lib/utils'

/** Radio-style choice rows built on the existing toggle group. */
const CHOICE =
  'h-auto w-full min-w-0 shrink items-start justify-start gap-3 rounded-lg bg-card px-3 py-2.5 text-start whitespace-normal data-[state=on]:border-primary'

/** A language's name in the interface language; the platform may not know every tag. */
function displayName(tag: Locale, inLanguage: string): string {
  try {
    return new Intl.DisplayNames([inLanguage], { type: 'language' }).of(tag) ?? ''
  } catch {
    return ''
  }
}

export interface LanguagesStepViewProps {
  steps: readonly OnboardingStepId[]
  /** The interface languages on offer. */
  locales: readonly Locale[]
  appLanguage: Locale
  learning: LearningLanguage
  query: string
  onQuery: (query: string) => void
  onAppLanguage: (locale: Locale) => void
  onLearning: (language: LearningLanguage) => void
  /** The last choice of learning language could not be saved. */
  error?: boolean
  saving?: boolean
  actions: ReactNode
  back?: boolean
  onBack?: () => void
  dir?: 'ltr' | 'rtl'
  live?: boolean
}

/** First setup step (ENGC-202): the language of the app and the language to learn. */
export function LanguagesStepView({
  steps,
  locales,
  appLanguage,
  learning,
  query,
  onQuery,
  onAppLanguage,
  onLearning,
  error,
  saving,
  actions,
  back,
  onBack,
  dir,
  live,
}: LanguagesStepViewProps) {
  const { t, i18n } = useTranslation()
  const appId = useId()
  const learnId = useId()
  const list = useRef<HTMLDivElement>(null)
  const found = searchLocales(query, locales)
  const Heading = live ? 'h2' : 'h4'

  // The preselected language may be far down a long list; show it when the step opens.
  useEffect(() => {
    if (live) list.current?.querySelector('[data-state=on]')?.scrollIntoView({ block: 'nearest' })
  }, [live])

  return (
    <OnboardingFrame
      live={live}
      steps={steps}
      at="languages"
      dir={dir}
      back={back}
      onBack={onBack}
      title={t('screens.onboarding.languages.title')}
      body={t('screens.onboarding.languages.body')}
      actions={actions}
    >
      <div className="grid grid-cols-1 items-start gap-6 sm:grid-cols-2">
        <section aria-labelledby={appId} className="min-w-0 space-y-2">
          <Heading id={appId} className="text-sm font-medium">
            {t('screens.onboarding.languages.app')}
          </Heading>
          <div className="relative">
            <Search
              aria-hidden="true"
              className="text-muted-foreground absolute start-3 top-2.5 size-4"
            />
            <Input
              type="search"
              className="ps-9"
              data-testid="onboarding-search"
              aria-label={t('screens.onboarding.languages.search')}
              placeholder={t('screens.onboarding.languages.search')}
              value={query}
              onChange={(e) => onQuery(e.target.value)}
            />
          </div>
          {found.length === 0 ? (
            <p role="status" className="text-muted-foreground px-1 py-3 text-sm">
              {t('screens.onboarding.languages.noResults')}
            </p>
          ) : (
            <div
              ref={list}
              role="region"
              aria-labelledby={appId}
              tabIndex={0}
              className="focus-visible:ring-ring/50 h-56 overflow-auto rounded-lg border p-1 outline-none focus-visible:ring-[3px]"
            >
              <ToggleGroup
                type="single"
                dir={dir}
                orientation="vertical"
                spacing={1}
                value={appLanguage}
                // Choosing the selected row again would clear it; there is always an app language.
                onValueChange={(value) => value && onAppLanguage(value)}
                aria-labelledby={appId}
                className="w-full flex-col items-stretch"
              >
                {found.map((tag) => (
                  <ToggleGroupItem
                    key={tag}
                    value={tag}
                    data-testid={`onboarding-language-${tag}`}
                    className="group/lang h-auto w-full shrink justify-start gap-2 py-1.5 text-start whitespace-normal"
                  >
                    <span className="min-w-0 flex-1">
                      {/* Direction on an inline element: a right-to-left name keeps its row's alignment. */}
                      <span className="block">
                        <bdi lang={tag} dir={localeDir(tag)}>
                          {localeName(tag)}
                        </bdi>
                      </span>
                      <span className="text-muted-foreground block text-xs font-normal">
                        {displayName(tag, i18n.language)}
                      </span>
                    </span>
                    <Check
                      aria-hidden="true"
                      className="text-primary invisible size-4 group-data-[state=on]/lang:visible"
                    />
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </div>
          )}
        </section>
        <section aria-labelledby={learnId} className="min-w-0 space-y-2">
          <Heading id={learnId} className="text-sm font-medium">
            {t('screens.onboarding.languages.learn')}
          </Heading>
          <ToggleGroup
            type="single"
            dir={dir}
            variant="outline"
            orientation="vertical"
            spacing={2}
            value={learning}
            disabled={saving}
            onValueChange={(value) => value && onLearning(value as LearningLanguage)}
            aria-labelledby={learnId}
            className="w-full flex-col items-stretch"
          >
            {(['en', 'zh'] as const).map((code) => (
              <ToggleGroupItem
                key={code}
                value={code}
                data-testid={`onboarding-learn-${code}`}
                className={cn(CHOICE, 'group/learn')}
              >
                <span className="min-w-0 flex-1">
                  <span className="block">{t(`learning.${code}`)}</span>
                  <span className="text-muted-foreground block text-xs font-normal">
                    {t(`screens.onboarding.languages.hint.${code}`)}
                  </span>
                </span>
                <Check
                  aria-hidden="true"
                  className="text-primary invisible mt-0.5 size-4 group-data-[state=on]/learn:visible"
                />
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          {error && (
            <p role="alert" className="text-destructive text-sm">
              {t('learning.saveError')}
            </p>
          )}
          <p className="text-muted-foreground text-xs">
            {t('screens.onboarding.languages.follow')}
          </p>
        </section>
      </div>
    </OnboardingFrame>
  )
}
