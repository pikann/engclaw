import { Direction } from 'radix-ui'
import { useMemo, useState } from 'react'
import { I18nextProvider, useTranslation } from 'react-i18next'
import {
  CoachingScreen,
  FeedbackLevelSetting,
  type CoachingState,
} from '@/components/screens/coaching-screens'
import { Choices, Group, longTextInstance, SIZES } from '@/components/screens/gallery'
import { Button } from '@/components/ui/button'
import { TooltipProvider } from '@/components/ui/tooltip'
import { addGalleryStrings } from '@/lib/gallery-strings'
import { setThemePreference, useThemePreference } from '@/lib/theme'

addGalleryStrings()

const GROUPS: [string, string, [CoachingState, string][]][] = [
  [
    'confirm',
    'Did you say …?',
    [
      ['clear', 'Nothing marked'],
      ['question', 'A word to confirm'],
      ['ignored', 'Not answered, conversation went on'],
      ['confirmed', 'Yes: sound panel'],
      ['mouth', 'Mouth shown'],
      ['tryRecording', 'Try again: recording'],
      ['tryChecking', 'Try again: checking'],
      ['tryGood', 'Try again: clear'],
      ['tryStill', 'Try again: still unclear'],
    ],
  ],
  [
    'correct',
    'No, or Not what you said?',
    [
      ['edit', 'Editing'],
      ['suggest', 'Word chosen: similar-sounding words'],
      ['noSimilar', 'Word chosen: none found'],
      ['rechecking', 'Checking the same recording'],
      ['mismatch', 'Text does not match the recording'],
      ['failed', 'Check failed'],
      ['corrected', 'Corrected message replaces the old one'],
    ],
  ],
  [
    'record',
    'Record button',
    [
      ['listening', 'Listening'],
      ['thinking', 'Reply being generated'],
      ['speaking', 'Agent speaking'],
    ],
  ],
  [
    'edge',
    'Other states',
    [
      ['captionsOff', 'Captions hidden'],
      ['noModels', 'Pronunciation models missing'],
      ['analysisFailed', 'Check failed for one message'],
      ['reopened', 'Reopened conversation (recording gone)'],
    ],
  ],
]

/** Dev/test-only gallery of the proposed Converse coaching and correction (ENGC-244). */
export function ScreensCoaching() {
  const { t, i18n } = useTranslation()
  const theme = useThemePreference()
  const [sizeIdx, setSizeIdx] = useState(0)
  const [dir, setDir] = useState<'ltr' | 'rtl'>('ltr')
  const [text, setText] = useState<'en' | 'long'>('en')
  const long = useMemo(longTextInstance, [])
  const size = SIZES[sizeIdx]!
  return (
    <TooltipProvider>
      <main className="space-y-10 p-8" data-testid="screens-coaching">
        <header className="flex flex-wrap items-center gap-6">
          <h1 className="text-3xl font-semibold">Converse coaching and correction (proposal)</h1>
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
            <div key={text} dir={dir} className="space-y-10">
              {GROUPS.map(([id, title, states]) => (
                <Group
                  key={id}
                  id={id}
                  title={title}
                  states={states}
                  size={size}
                  render={(state) => <CoachingScreen width={size.w} state={state} />}
                />
              ))}
              <section className="max-w-2xl space-y-4" data-testid="frame-level">
                <h2 className="text-2xl font-semibold">Settings</h2>
                {(['Off', 'Light', 'Balanced', 'Detailed'] as const).map((level) => (
                  <FeedbackLevelSetting key={level} level={level} />
                ))}
              </section>
            </div>
          </Direction.Provider>
        </I18nextProvider>
      </main>
    </TooltipProvider>
  )
}
