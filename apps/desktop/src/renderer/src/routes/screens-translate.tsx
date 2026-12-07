import { Direction } from 'radix-ui'
import { useMemo, useState } from 'react'
import { I18nextProvider, useTranslation } from 'react-i18next'
import { Choices, Group, longTextInstance, SIZES } from '@/components/screens/gallery'
import {
  FloatingButton,
  QuickAccessNotice,
  QuickAccessSettings,
  QuickWindow,
  TranslateHome,
  TranslateScreen,
  TrayMenu,
  type AccessState,
  type FloatState,
  type QuickState,
  type TranslateState,
  type TrayPlatform,
} from '@/components/screens/translate-screens'
import { Button } from '@/components/ui/button'
import { TooltipProvider } from '@/components/ui/tooltip'
import { addGalleryStrings } from '@/lib/gallery-strings'
import { setThemePreference, useThemePreference } from '@/lib/theme'

addGalleryStrings()

const RESULTS: [TranslateState, string][] = [
  ['empty', 'Empty'],
  ['options', 'Translation options, language detected'],
  ['chosen', 'Language chosen by the user'],
  ['unsure', 'Detection unsure'],
  ['long', 'Long text'],
  ['rtlText', 'Right-to-left translation'],
  ['word', 'Single word'],
  ['correction', 'Correction with changes'],
  ['correct', 'Already correct'],
  ['spelling', 'Misspelled word'],
]

const PROBLEMS: [TranslateState, string][] = [
  ['loading', 'Working'],
  ['noProvider', 'No AI provider'],
  ['unauthorized', 'Unauthorized'],
  ['rate', 'Rate limit'],
  ['quota', 'Quota used up'],
  ['timeout', 'Timeout'],
  ['failed', 'Failed'],
  ['tooLong', 'Input too long'],
  ['fallback', 'Plain single-result fallback'],
]

const HISTORY: [TranslateState, string][] = [
  ['history', 'History open'],
  ['historyEmpty', 'Nothing saved'],
  ['historyOff', 'Saving turned off'],
]

const ANALYSIS: [TranslateState, string][] = [
  ['analysis', 'Analysis of a sentence'],
  ['analysisParagraph', 'Analysis of a paragraph'],
  ['analysisLoading', 'Analysing'],
  ['analysisFailed', 'Reply could not be read'],
]

const QUICK: [QuickState, string][] = [
  ['empty', 'Just opened'],
  ['options', 'Translation options'],
  ['correction', 'Correction, window pinned'],
  ['dictionary', 'Dictionary inside the window'],
  ['noProvider', 'No AI provider'],
  ['failed', 'Failed'],
  ['analysis', 'Analysis, sections closed'],
  ['analysisParagraph', 'Analysis of a paragraph'],
]

const FLOAT: [FloatState, string][] = [
  ['rest', 'Resting: a faint handle'],
  ['hover', 'Hover'],
  ['drag', 'Dragging'],
  ['menu', 'Menu'],
]

const TRAY: [TrayPlatform, string][] = [
  ['macos', 'macOS menu bar'],
  ['windows', 'Windows tray'],
  ['linux', 'Linux tray'],
]

const ACCESS: [AccessState, string][] = [
  ['off', 'Off'],
  ['on', 'On (default)'],
  ['recording', 'Recording a shortcut'],
  ['taken', 'Shortcut taken'],
  ['invalid', 'Shortcut invalid'],
  ['noShortcut', 'Shortcut turned off'],
  ['noFloating', 'Floating button unsupported'],
  ['noTray', 'No tray on this desktop'],
]

const QUICK_SIZE = { w: 420, h: 560 } as const

function Frame({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <figure className="space-y-2" data-testid={`frame-${id}`}>
      <figcaption id={`cap-${id}`} className="text-sm font-medium">
        {title}
      </figcaption>
      <div role="group" aria-labelledby={`cap-${id}`}>
        {children}
      </div>
    </figure>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-6 border-b pb-10">
      <h2 className="text-2xl font-semibold">{title}</h2>
      <div className="flex flex-wrap items-start gap-6">{children}</div>
    </section>
  )
}

/** Dev/test-only gallery of the proposed Translate screen and quick access (ENGC-223). */
export function ScreensTranslate() {
  const { t, i18n } = useTranslation()
  const theme = useThemePreference()
  const [sizeIdx, setSizeIdx] = useState(0)
  const [dir, setDir] = useState<'ltr' | 'rtl'>('ltr')
  const [text, setText] = useState<'en' | 'long'>('en')
  const long = useMemo(longTextInstance, [])
  const size = SIZES[sizeIdx]!
  return (
    <TooltipProvider>
      <main className="space-y-10 p-8" data-testid="screens-translate">
        <header className="flex flex-wrap items-center gap-6">
          <h1 className="text-3xl font-semibold">Translate and quick access (proposal)</h1>
          <Choices
            label={t('settings.theme')}
            testId="ds-theme"
            values={['light', 'dark']}
            value={theme === 'dark' ? 'dark' : 'light'}
            onChange={setThemePreference}
          />
          <Choices
            label={t('language.label')}
            testId="lang"
            values={['en', 'long']}
            value={text}
            onChange={(v) => {
              setText(v)
              if (v === 'en') void i18n.changeLanguage(v)
            }}
          />
          <Choices
            label="Direction"
            testId="dir"
            values={['ltr', 'rtl']}
            value={dir}
            onChange={setDir}
          />
          <div role="group" aria-label="Window size" className="flex gap-2">
            {SIZES.map((s, i) => (
              <Button
                key={s.w}
                size="sm"
                variant={sizeIdx === i ? 'default' : 'outline'}
                aria-pressed={sizeIdx === i}
                data-testid={`size-${s.w}`}
                onClick={() => setSizeIdx(i)}
              >
                {s.w}×{s.h}
              </Button>
            ))}
          </div>
        </header>

        <I18nextProvider i18n={text === 'long' ? long : i18n}>
          <Direction.Provider dir={dir}>
            <div key={text} className="space-y-10">
              <Group
                id="home"
                title="Sidebar entry and Home card"
                states={[
                  ['ready', 'Learning English'],
                  ['noProvider', 'No AI provider'],
                  ['mandarin', 'Learning Mandarin'],
                ]}
                size={size}
                render={(state) => <TranslateHome width={size.w} state={state} dir={dir} />}
              />
              <Group
                id="results"
                title="Translate: results"
                states={RESULTS}
                size={size}
                render={(state) => <TranslateScreen width={size.w} state={state} dir={dir} />}
              />
              <Group
                id="problems"
                title="Translate: states"
                states={PROBLEMS}
                size={size}
                render={(state) => <TranslateScreen width={size.w} state={state} dir={dir} />}
              />
              <Group
                id="analysis"
                title="Translate: analysis"
                states={ANALYSIS}
                size={size}
                render={(state) => <TranslateScreen width={size.w} state={state} dir={dir} />}
              />
              <Group
                id="history"
                title="Translate: history"
                states={HISTORY}
                size={size}
                render={(state) => <TranslateScreen width={size.w} state={state} dir={dir} />}
              />
              <Section title="Quick translate window (420 × 560)">
                {QUICK.map(([state, name]) => (
                  <Frame key={state} id={`quick-${state}`} title={name}>
                    <div
                      className="overflow-hidden rounded-lg border shadow-md"
                      style={{ width: QUICK_SIZE.w, height: QUICK_SIZE.h }}
                    >
                      <QuickWindow state={state} dir={dir} />
                    </div>
                  </Frame>
                ))}
              </Section>
              <Section title="Floating button (right edge = screen edge)">
                {FLOAT.map(([state, name]) => (
                  <Frame key={state} id={`float-${state}`} title={name}>
                    <FloatingButton state={state} />
                  </Frame>
                ))}
              </Section>
              <Section title="Tray and menu bar">
                {TRAY.map(([platform, name]) => (
                  <Frame key={platform} id={`tray-${platform}`} title={name}>
                    <TrayMenu platform={platform} />
                  </Frame>
                ))}
              </Section>
              <Section title="Quick access: first close">
                <Frame id="access-closed" title="First time the window is closed">
                  <QuickAccessNotice />
                </Frame>
              </Section>
              <Section title="Quick access: settings">
                {ACCESS.map(([state, name]) => (
                  <Frame key={state} id={`access-${state}`} title={name}>
                    <div dir={dir} className="w-[640px]">
                      <QuickAccessSettings state={state} />
                    </div>
                  </Frame>
                ))}
              </Section>
            </div>
          </Direction.Provider>
        </I18nextProvider>
      </main>
    </TooltipProvider>
  )
}
