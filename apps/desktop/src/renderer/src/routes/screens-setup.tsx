import { Direction } from 'radix-ui'
import { useMemo, useState } from 'react'
import { I18nextProvider, useTranslation } from 'react-i18next'
import { HomeLauncherScreen, type LauncherState } from '@/components/screens/home-launcher-screens'
import {
  DictionaryStep,
  DoneStep,
  LanguagesStep,
  ModelsStep,
  type DictionaryState,
  type DoneState,
  type LanguagesState,
  type ModelsState,
} from '@/components/screens/onboarding-screens'
import { Button } from '@/components/ui/button'
import { Choices, Group, longTextInstance, SIZES } from '@/components/screens/gallery'
import { TooltipProvider } from '@/components/ui/tooltip'
import { setThemePreference, useThemePreference } from '@/lib/theme'
import { addGalleryStrings } from '@/lib/gallery-strings'

addGalleryStrings()

const HOME: [LauncherState, string][] = [
  ['ready', 'Nothing to do'],
  ['missing', 'Models missing'],
  ['update', 'Models outdated'],
  ['downloading', 'Models downloading'],
  ['offline', 'Offline'],
  ['noProvider', 'No AI provider'],
  ['mandarin', 'Learning Mandarin'],
]

const LANGUAGE_STATES: [LanguagesState, string][] = [
  ['default', 'Default'],
  ['mandarin', 'Mandarin selected'],
  ['noResults', 'Search with no result'],
]

const MODEL_STATES: [ModelsState, string][] = [
  ['loading', 'Checking'],
  ['missing', 'Not downloaded'],
  ['downloading', 'Downloading'],
  ['paused', 'Paused'],
  ['offline', 'Offline'],
  ['failed', 'Failed'],
  ['lowDisk', 'Not enough disk space'],
  ['unwritable', 'Folder not writable'],
  ['ready', 'Already complete'],
  ['outdated', 'Outdated models'],
  ['lowDiskUpdate', 'Update without room for both'],
]

const DICTIONARY_STATES: [DictionaryState, string][] = [
  ['loading', 'Looking'],
  ['available', 'Pack available'],
  ['more', 'Adding more dictionaries'],
  ['noPack', 'No pack for this language'],
  ['mandarin', 'Learning Mandarin'],
  ['downloading', 'Downloading'],
  ['offline', 'Offline'],
  ['failed', 'Download failed'],
  ['lowDisk', 'Not enough disk space'],
  ['importing', 'Importing'],
  ['importFailed', 'Protected file refused'],
  ['imported', 'Imported'],
  ['ready', 'Already complete'],
]

const DONE_STATES: [DoneState, string][] = [
  ['done', 'Everything ready'],
  ['downloading', 'Models still downloading'],
  ['skipped', 'Steps skipped'],
]

/** Dev/test-only gallery of the proposed Home (ENGC-219) and first-run setup (ENGC-200). */
export function ScreensSetup() {
  const { t, i18n } = useTranslation()
  const theme = useThemePreference()
  const [sizeIdx, setSizeIdx] = useState(0)
  const [dir, setDir] = useState<'ltr' | 'rtl'>('ltr')
  const [text, setText] = useState<'en' | 'vi' | 'long'>(i18n.language === 'vi' ? 'vi' : 'en')
  const long = useMemo(longTextInstance, [])
  const size = SIZES[sizeIdx]!
  return (
    <TooltipProvider>
      <main className="space-y-10 p-8" data-testid="screens-setup">
        <header className="flex flex-wrap items-center gap-6">
          <h1 className="text-3xl font-semibold">Home and setup (proposal)</h1>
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
            values={['en', 'vi', 'long']}
            value={text}
            onChange={(v) => {
              setText(v)
              if (v !== 'long') void i18n.changeLanguage(v)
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
            {/* Remount on language change so uncontrolled choices follow it. */}
            <div key={text} className="space-y-10">
              <Group
                id="launcher"
                title="Home"
                states={HOME}
                size={size}
                render={(state) => <HomeLauncherScreen width={size.w} state={state} dir={dir} />}
              />
              <Group
                id="languages"
                title="Setup 1: languages"
                states={LANGUAGE_STATES}
                size={size}
                render={(state) => <LanguagesStep state={state} dir={dir} />}
              />
              <Group
                id="models"
                title="Setup 2: speech models"
                states={MODEL_STATES}
                size={size}
                render={(state) => <ModelsStep state={state} dir={dir} />}
              />
              <Group
                id="dictionary"
                title="Setup 3: dictionary"
                states={DICTIONARY_STATES}
                size={size}
                render={(state) => <DictionaryStep state={state} dir={dir} />}
              />
              <Group
                id="done"
                title="Setup: done"
                states={DONE_STATES}
                size={size}
                render={(state) => <DoneStep state={state} dir={dir} />}
              />
              <Group
                id="upgrade"
                title="Existing users: only the steps that need action"
                states={[
                  ['models', 'Update models'],
                  ['dictionary', 'Set up dictionaries'],
                ]}
                size={size}
                render={(state) =>
                  state === 'models' ? (
                    <ModelsStep state="outdated" upgrade dir={dir} />
                  ) : (
                    <DictionaryStep state="available" upgrade dir={dir} />
                  )
                }
              />
            </div>
          </Direction.Provider>
        </I18nextProvider>
      </main>
    </TooltipProvider>
  )
}
