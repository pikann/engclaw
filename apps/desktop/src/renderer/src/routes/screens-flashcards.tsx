import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { DeckApiProvider } from '@/components/flashcards/deck-api'
import { Flashcards, type FlashcardsTab } from '@/components/flashcards/flashcards'
import { Choices, SIZES } from '@/components/screens/gallery'
import { fakeDeckApi, type FlashcardsScreenState } from '@/components/screens/flashcards-screens'
import { TooltipProvider } from '@/components/ui/tooltip'
import { addGalleryStrings } from '@/lib/gallery-strings'
import { setThemePreference, useThemePreference } from '@/lib/theme'

addGalleryStrings()

/** [frame id, caption, sample deck, selected set, tab, root drill unavailable]. */
const FRAMES: [string, string, FlashcardsScreenState, number | null, FlashcardsTab, boolean][] = [
  ['all-review', 'All cards, reviewing an idiom', 'sets', null, 'review', false],
  ['set-review', 'One set, reviewing', 'sets', 2, 'review', false],
  ['set-cards', 'One set, its cards', 'sets', 2, 'cards', false],
  ['ai-set-stats', 'A set made with the AI agent, stats', 'sets', 3, 'stats', false],
  ['empty-deck', 'Empty deck', 'empty', null, 'review', false],
  ['empty-set', 'Empty set', 'emptySet', 3, 'cards', false],
  [
    'drill-unavailable',
    'Root drill asked for while learning Mandarin',
    'sets',
    null,
    'review',
    true,
  ],
]

function Frame({
  id,
  title,
  size,
  children,
}: {
  id: string
  title: string
  size: (typeof SIZES)[number]
  children: React.ReactNode
}) {
  return (
    <figure className="space-y-2" data-testid={`frame-${id}`}>
      <figcaption id={`cap-${id}`} className="text-sm font-medium">
        {title}
      </figcaption>
      <div
        role="group"
        aria-labelledby={`cap-${id}`}
        className="bg-background overflow-hidden rounded-lg border shadow-sm"
        style={{ width: size.w, height: size.h }}
      >
        {children}
      </div>
    </figure>
  )
}

function Screen({
  state,
  setId,
  tab,
  drillUnavailable,
}: {
  state: FlashcardsScreenState
  setId: number | null
  tab: FlashcardsTab
  drillUnavailable: boolean
}) {
  const api = useMemo(() => fakeDeckApi(state), [state])
  const [selected, setSelected] = useState(setId)
  return (
    <DeckApiProvider api={api}>
      <Flashcards
        setId={selected}
        onSetChange={setSelected}
        drillRootId={null}
        rootDrillUnavailable={drillUnavailable}
        onDrillExit={() => undefined}
        initialTab={tab}
      />
    </DeckApiProvider>
  )
}

/** Dev/test-only gallery of the Flashcards page with sets (ENGC-270/271). */
export function ScreensFlashcards() {
  const { t, i18n } = useTranslation()
  const theme = useThemePreference()
  const [sizeIdx, setSizeIdx] = useState(0)
  const size = SIZES[sizeIdx]!
  return (
    <TooltipProvider>
      <main className="space-y-10 p-8" data-testid="screens-flashcards">
        <header className="flex flex-wrap items-center gap-6">
          <h1 className="text-3xl font-semibold">Flashcards screens</h1>
          <Choices
            label={t('settings.theme')}
            testId="ds-theme"
            values={['light', 'dark']}
            value={theme === 'dark' ? 'dark' : 'light'}
            onChange={(v) => setThemePreference(v)}
          />
          <Choices
            label={t('language.label')}
            testId="lang"
            values={['en', 'vi']}
            value={i18n.language === 'vi' ? 'vi' : 'en'}
            onChange={(v) => void i18n.changeLanguage(v)}
          />
          <Choices
            label="Window size"
            testId="size"
            values={SIZES.map((s) => String(s.w))}
            value={String(size.w)}
            onChange={(v) => setSizeIdx(SIZES.findIndex((s) => String(s.w) === v))}
          />
        </header>
        <section className="space-y-6">
          {FRAMES.map(([id, title, state, setId, tab, drill]) => (
            <Frame key={`${id}-${size.w}`} id={id} title={title} size={size}>
              <Screen state={state} setId={setId} tab={tab} drillUnavailable={drill} />
            </Frame>
          ))}
        </section>
      </main>
    </TooltipProvider>
  )
}
