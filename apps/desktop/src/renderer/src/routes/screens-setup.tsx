import { createInstance, type i18n as I18n } from 'i18next'
import { Direction } from 'radix-ui'
import { useMemo, useState } from 'react'
import { I18nextProvider, useTranslation } from 'react-i18next'
import { i18nOptions, resources } from '@engclaw/i18n'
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
import { TooltipProvider } from '@/components/ui/tooltip'
import { setThemePreference, useThemePreference } from '@/lib/theme'
import { addGalleryStrings } from '@/lib/gallery-strings'

addGalleryStrings()

/** Window presets: minimum, default and wide (IA doc §0.2). */
const SIZES = [
  { w: 960, h: 600 },
  { w: 1280, h: 800 },
  { w: 1600, h: 900 },
] as const

/** English made about 40% longer, to check wrapping before the new languages exist. */
function lengthen(value: unknown): unknown {
  if (typeof value === 'string')
    return value
      .split(/(\{\{[^}]+\}\})/)
      .map((part) =>
        part.startsWith('{{')
          ? part
          : part.replace(/[A-Za-z]{3,}/g, (w) => w + w.slice(-Math.ceil(w.length * 0.4))),
      )
      .join('')
  return Object.fromEntries(Object.entries(value as object).map(([k, v]) => [k, lengthen(v)]))
}

function longTextInstance(): I18n {
  const instance = createInstance()
  void instance.init({
    ...i18nOptions,
    ns: [...i18nOptions.ns],
    resources: { en: lengthen(resources.en) as (typeof resources)['en'] },
    lng: 'en',
    initAsync: false,
  })
  addGalleryStrings(instance, lengthen as (s: object) => object)
  return instance
}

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

function Group<S extends string>({
  id,
  title,
  states,
  size,
  render,
}: {
  id: string
  title: string
  states: [S, string][]
  size: (typeof SIZES)[number]
  render: (state: S) => React.ReactNode
}) {
  return (
    <section aria-labelledby={`g-${id}`} className="space-y-6 border-b pb-10">
      <h2 id={`g-${id}`} className="text-2xl font-semibold">
        {title}
      </h2>
      {states.map(([state, name]) => (
        <figure key={state} className="space-y-2" data-testid={`frame-${id}-${state}`}>
          <figcaption id={`cap-${id}-${state}`} className="text-sm font-medium">
            {name}
          </figcaption>
          <div
            role="group"
            aria-labelledby={`cap-${id}-${state}`}
            className="overflow-hidden rounded-lg border shadow-sm"
            style={{ width: size.w, height: size.h }}
          >
            {render(state)}
          </div>
        </figure>
      ))}
    </section>
  )
}

function Choices<V extends string>({
  label,
  values,
  value,
  onChange,
  testId,
}: {
  label: string
  values: readonly V[]
  value: V
  onChange: (value: V) => void
  testId: string
}) {
  return (
    <div role="group" aria-label={label} className="flex gap-2">
      {values.map((v) => (
        <Button
          key={v}
          size="sm"
          variant={value === v ? 'default' : 'outline'}
          aria-pressed={value === v}
          data-testid={`${testId}-${v}`}
          onClick={() => onChange(v)}
        >
          {v}
        </Button>
      ))}
    </div>
  )
}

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
