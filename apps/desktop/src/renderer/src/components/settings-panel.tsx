import { useEffect, useId, useState, type ReactNode } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { useTranslation } from 'react-i18next'
import {
  BookOpen,
  Bot,
  CheckCircle2,
  Database,
  FileText,
  Mic,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  UserRound,
  Zap,
} from 'lucide-react'
import { PronunciationFeedback } from '@engclaw/ipc-contract'
import type { AppSettings } from '@engclaw/ipc-contract'
import { setThemePreference, useThemePreference, type ThemePreference } from '@/lib/theme'
import { cn } from '@/lib/utils'
import { PronunciationGuideLanguageSelect, useLearningLanguage } from '@/lib/learning-language'
import { refreshPracticeVoice } from '@/lib/practice-voice'
import { HearReference } from '@/components/hear-reference'
import { PracticeVoiceSwitch } from '@/components/practice-voice'
import { LanguageSwitcher } from '@/components/language-switcher'
import { LlmProviderPanel } from '@/components/llm-provider-panel'
import { AccountPanel } from '@/components/account/account-form'
import { DictionariesPanel } from '@/components/dictionaries/dictionaries-panel'
import { LicensesPanel } from '@/components/licenses-panel'
import { ModelsPanel } from '@/components/models-panel'
import { PrivacyPanel } from '@/components/privacy-panel'
import { QuickAccessCard } from '@/components/translate/quick-access-settings'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'

const THEMES = ['system', 'light', 'dark'] as const satisfies readonly ThemePreference[]

const SECTIONS = [
  { id: 'general', icon: SlidersHorizontal, label: 'settings.general' },
  { id: 'account', icon: UserRound, label: 'account.title' },
  { id: 'quick', icon: Zap, label: 'translator.access.title' },
  { id: 'models', icon: Mic, label: 'models.title' },
  { id: 'dictionaries', icon: BookOpen, label: 'screens.onboarding.done.row.dictionary' },
  { id: 'agent', icon: Bot, label: 'settings.llm.title' },
  { id: 'data', icon: Database, label: 'settings.data' },
  { id: 'privacy', icon: ShieldCheck, label: 'settings.privacy' },
  { id: 'licenses', icon: FileText, label: 'settings.licenses' },
] as const

/** What "Play sample" says: English to listen to, so it is not translated. */
const VOICE_SAMPLE = 'The weather is really lovely this morning.'

/** A titled group of rows, rendered as a single card. */
function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  const headingId = useId()
  return (
    <section aria-labelledby={headingId} className="space-y-3">
      <div>
        <h2 id={headingId} className="text-base font-semibold">
          {title}
        </h2>
        {hint && <p className="text-muted-foreground text-sm">{hint}</p>}
      </div>
      {children}
    </section>
  )
}

/** One label + description on the left, its control on the right. */
function SettingRow({
  label,
  hint,
  labelId,
  children,
}: {
  label: string
  hint?: string
  labelId?: string
  children: ReactNode
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-3.5">
      <div className="min-w-0 flex-1 basis-56">
        <div id={labelId} className="text-sm font-medium">
          {label}
        </div>
        {hint && <p className="text-muted-foreground mt-0.5 text-xs">{hint}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  )
}

const rows =
  'divide-border border-border bg-card divide-y overflow-hidden rounded-xl border shadow-xs'

/** UI language, recording and update preferences, models, and wiping local data. */
export function SettingsPanel() {
  const { t } = useTranslation()
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [deleted, setDeleted] = useState(false)
  // Signed in with sync on: the question "also delete the copy in my account?" (default no).
  const [synced, setSynced] = useState(false)
  const [alsoCloud, setAlsoCloud] = useState(false)
  const [signedIn, setSignedIn] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [params, setParams] = useSearchParams()
  const requested = params.get('tab')
  const tab = SECTIONS.find((s) => s.id === requested)?.id ?? SECTIONS[0].id
  const setTab = (next: string) => setParams({ tab: next }, { replace: true })
  const theme = useThemePreference()
  const navigate = useNavigate()

  const runSetup = async (): Promise<void> => {
    await window.engclaw.app.updateSettings({
      onboarding: { flow: 'new', done: false, step: null },
    })
    await navigate('/setup')
  }

  useEffect(() => {
    void window.engclaw.app.getSettings().then(setSettings)
  }, [])

  const toggle = async (key: keyof AppSettings, value: boolean): Promise<void> =>
    setSettings(await window.engclaw.app.updateSettings({ [key]: value }))

  const setLimit = async (key: 'newCardsPerDay' | 'reviewsPerDay', raw: string): Promise<void> => {
    const n = Number(raw)
    if (!Number.isInteger(n) || n < 0) return
    setSettings(await window.engclaw.app.updateSettings({ [key]: n }))
  }

  const guideLanguageId = useId()
  const voiceId = useId()
  const learningLanguage = useLearningLanguage()
  const silenceId = useId()
  const feedbackId = useId()
  const grammarId = useId()
  const updatesId = useId()
  const imagesId = useId()
  const newCardsId = useId()
  const reviewsId = useId()
  const gameReviewsId = useId()

  return (
    <div data-testid="settings-panel" className="space-y-8">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">{t('settings.title')}</h1>
        <p className="text-muted-foreground mt-1 text-sm">{t('settings.subtitle')}</p>
      </header>

      <Tabs
        value={tab}
        onValueChange={setTab}
        orientation="vertical"
        className="grid grid-cols-[minmax(0,1fr)] gap-8 md:grid-cols-[11rem_minmax(0,1fr)]"
      >
        <TabsList
          variant="line"
          aria-label={t('settings.nav')}
          className="h-auto w-full justify-start overflow-x-auto p-0 md:w-full md:flex-col md:items-stretch md:self-start"
        >
          {SECTIONS.map(({ id, icon: Icon, label }) => (
            <TabsTrigger
              key={id}
              value={id}
              data-testid={`settings-tab-${id}`}
              className="hover:bg-muted/60 data-[state=active]:bg-muted h-auto flex-none justify-start gap-2 px-3 py-2 text-start after:hidden"
            >
              <Icon aria-hidden="true" className="size-4" />
              {t(label)}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="account" className="min-w-0 outline-none">
          <Section title={t('account.title')}>
            <AccountPanel />
          </Section>
        </TabsContent>
        <TabsContent value="quick" className="min-w-0 outline-none">
          <QuickAccessCard />
        </TabsContent>

        <TabsContent value="general" className="min-w-0 outline-none">
          <Section title={t('settings.general')}>
            <div className={rows}>
              <SettingRow label={t('settings.language')} hint={t('settings.languageHint')}>
                <LanguageSwitcher />
              </SettingRow>
              <SettingRow
                label={t('pronunciation.settingsLabel')}
                hint={t('pronunciation.settingsHint')}
                labelId={guideLanguageId}
              >
                <PronunciationGuideLanguageSelect id={guideLanguageId} />
              </SettingRow>
              {learningLanguage === 'en' && (
                <SettingRow label={t('voice.label')} hint={t('voice.hint')} labelId={voiceId}>
                  <div className="flex flex-wrap items-start gap-2">
                    <HearReference text={VOICE_SAMPLE} label={t('voice.sample')} variant="ghost" />
                    <PracticeVoiceSwitch labelledBy={voiceId} />
                  </div>
                </SettingRow>
              )}
              <SettingRow label={t('settings.setup')} hint={t('settings.setupHint')}>
                <Button
                  variant="outline"
                  size="sm"
                  data-testid="setting-run-setup"
                  onClick={() => void runSetup()}
                >
                  {t('settings.setupRun')}
                </Button>
              </SettingRow>
              <SettingRow label={t('settings.theme')} hint={t('settings.themeHint')}>
                <ToggleGroup
                  type="single"
                  variant="outline"
                  size="sm"
                  value={theme}
                  aria-label={t('settings.theme')}
                  onValueChange={(v) => {
                    if (!v) return
                    const k = v as ThemePreference
                    setThemePreference(k)
                    void window.engclaw.app.updateSettings({ theme: k })
                  }}
                >
                  {THEMES.map((k) => (
                    <ToggleGroupItem key={k} value={k} data-testid={`theme-${k}`}>
                      {t(`settings.theme${k[0]!.toUpperCase()}${k.slice(1)}`)}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </SettingRow>
              {settings && (
                <>
                  {learningLanguage === 'en' && (
                    <SettingRow
                      label={t('converse.coaching.levelLabel')}
                      hint={t(`converse.coaching.levelHint.${settings.pronunciationFeedback}`)}
                      labelId={feedbackId}
                    >
                      <ToggleGroup
                        type="single"
                        variant="outline"
                        size="sm"
                        value={settings.pronunciationFeedback}
                        aria-labelledby={feedbackId}
                        onValueChange={(v) => {
                          const level = PronunciationFeedback.safeParse(v)
                          if (!level.success) return
                          void window.engclaw.app
                            .updateSettings({ pronunciationFeedback: level.data })
                            .then(setSettings)
                        }}
                      >
                        {PronunciationFeedback.options.map((v) => (
                          <ToggleGroupItem key={v} value={v} data-testid={`feedback-${v}`}>
                            {t(`converse.coaching.level.${v}`)}
                          </ToggleGroupItem>
                        ))}
                      </ToggleGroup>
                    </SettingRow>
                  )}
                  <SettingRow
                    label={t('converse.grammar.settingLabel')}
                    hint={t('converse.grammar.settingHint')}
                    labelId={grammarId}
                  >
                    <Switch
                      data-testid="setting-grammar"
                      aria-labelledby={grammarId}
                      checked={settings.grammarFeedback}
                      onCheckedChange={(v) => void toggle('grammarFeedback', v)}
                    />
                  </SettingRow>
                  <SettingRow
                    label={t('settings.silenceAutoStop')}
                    hint={t('settings.silenceAutoStopHint')}
                    labelId={silenceId}
                  >
                    <Switch
                      data-testid="setting-silence"
                      aria-labelledby={silenceId}
                      checked={settings.silenceAutoStop}
                      onCheckedChange={(v) => void toggle('silenceAutoStop', v)}
                    />
                  </SettingRow>
                  <SettingRow
                    label={t('settings.checkForUpdates')}
                    hint={t('settings.checkForUpdatesHint')}
                    labelId={updatesId}
                  >
                    <Switch
                      data-testid="setting-updates"
                      aria-labelledby={updatesId}
                      checked={settings.checkForUpdates}
                      onCheckedChange={(v) => void toggle('checkForUpdates', v)}
                    />
                  </SettingRow>
                  <SettingRow
                    label={t('settings.wordImages')}
                    hint={t('settings.wordImagesHint')}
                    labelId={imagesId}
                  >
                    <Switch
                      data-testid="setting-word-images"
                      aria-labelledby={imagesId}
                      checked={settings.wordImages}
                      onCheckedChange={(v) => void toggle('wordImages', v)}
                    />
                  </SettingRow>
                  <SettingRow
                    label={t('settings.newCardsPerDay')}
                    hint={t('settings.newCardsPerDayHint')}
                    labelId={newCardsId}
                  >
                    <Input
                      type="number"
                      min={0}
                      max={200}
                      className="w-24"
                      data-testid="setting-new-cards"
                      aria-labelledby={newCardsId}
                      key={settings.newCardsPerDay}
                      defaultValue={settings.newCardsPerDay}
                      onBlur={(e) => void setLimit('newCardsPerDay', e.currentTarget.value)}
                    />
                  </SettingRow>
                  <SettingRow
                    label={t('settings.reviewsPerDay')}
                    hint={t('settings.reviewsPerDayHint')}
                    labelId={reviewsId}
                  >
                    <Input
                      type="number"
                      min={0}
                      max={2000}
                      className="w-24"
                      data-testid="setting-reviews"
                      aria-labelledby={reviewsId}
                      key={settings.reviewsPerDay}
                      defaultValue={settings.reviewsPerDay}
                      onBlur={(e) => void setLimit('reviewsPerDay', e.currentTarget.value)}
                    />
                  </SettingRow>
                  <SettingRow
                    label={t('settings.gamePassReviews')}
                    hint={t('settings.gamePassReviewsHint')}
                    labelId={gameReviewsId}
                  >
                    <Switch
                      data-testid="setting-game-pass-reviews"
                      aria-labelledby={gameReviewsId}
                      checked={settings.gamePassReviews}
                      onCheckedChange={(v) => void toggle('gamePassReviews', v)}
                    />
                  </SettingRow>
                </>
              )}
            </div>
          </Section>
        </TabsContent>
        <TabsContent value="models" className="min-w-0 outline-none">
          <Section title={t('models.title')} hint={t('settings.modelsHint')}>
            <ModelsPanel />
          </Section>
        </TabsContent>
        <TabsContent value="dictionaries" className="min-w-0 outline-none">
          <DictionariesPanel />
        </TabsContent>
        <TabsContent value="agent" className="min-w-0 outline-none">
          <Section title={t('settings.llm.title')}>
            <LlmProviderPanel />
          </Section>
        </TabsContent>

        <TabsContent value="data" className="min-w-0 outline-none">
          <Section title={t('settings.data')}>
            <div className={cn(rows, 'border-destructive/40')}>
              <SettingRow label={t('settings.deleteAll')} hint={t('settings.dataHint')}>
                <Button
                  variant="destructive"
                  data-testid="delete-all"
                  onClick={() => {
                    setDeleteError(null)
                    setAlsoCloud(false)
                    void Promise.all([
                      window.engclaw.engclaw.status().catch(() => null),
                      window.engclaw.sync.status().catch(() => null),
                    ]).then(([account, sync]) => {
                      setSignedIn(account?.state === 'signed-in')
                      setSynced(sync !== null && sync.state !== 'off')
                    })
                    setConfirming(true)
                  }}
                >
                  <Trash2 /> {t('settings.deleteAll')}
                </Button>
              </SettingRow>
            </div>
            {deleted && (
              <p
                role="status"
                className="text-success-soft-foreground bg-success-soft inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-sm"
                data-testid="delete-all-done"
              >
                <CheckCircle2 aria-hidden="true" className="size-4" /> {t('settings.deleted')}
              </p>
            )}
          </Section>
        </TabsContent>
        <TabsContent value="privacy" className="min-w-0 outline-none">
          <Section title={t('settings.privacy')}>
            <PrivacyPanel />
          </Section>
        </TabsContent>
        <TabsContent value="licenses" className="min-w-0 outline-none">
          <Section title={t('settings.licenses')}>
            <LicensesPanel />
          </Section>
        </TabsContent>
      </Tabs>

      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent>
          <DialogTitle>{t('settings.deleteTitle')}</DialogTitle>
          <DialogDescription>{t('settings.deleteBody')}</DialogDescription>
          {signedIn && (
            <p className="text-muted-foreground text-sm">{t('settings.deleteSignedIn')}</p>
          )}
          {synced && (
            <div className="flex items-start gap-3">
              <Switch
                id="delete-cloud"
                checked={alsoCloud}
                onCheckedChange={setAlsoCloud}
                data-testid="delete-cloud"
              />
              <div>
                <label htmlFor="delete-cloud" className="text-sm font-medium">
                  {t('settings.deleteCloud')}
                </label>
                <p className="text-muted-foreground text-xs">{t('settings.deleteCloudHint')}</p>
              </div>
            </div>
          )}
          {deleteError && (
            <p role="alert" className="text-destructive text-sm" data-testid="delete-error">
              {deleteError}
            </p>
          )}
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">{t('models.cancel')}</Button>
            </DialogClose>
            <Button
              variant="destructive"
              data-testid="delete-all-confirm"
              onClick={async () => {
                // The copy in the account goes first: if it cannot be reached, nothing is deleted and the person
                // can try again, instead of ending with data gone here and kept there against their choice.
                if (synced && alsoCloud) {
                  const erased = await window.engclaw.sync.eraseCloud()
                  if (!erased.ok) {
                    setDeleteError(
                      t(`sync.error.${erased.error === 'NOT_SIGNED_IN' ? 'AUTH' : erased.error}`),
                    )
                    return
                  }
                }
                await window.engclaw.app.deleteAllData()
                await refreshPracticeVoice()
                setSettings(await window.engclaw.app.getSettings())
                setDeleted(true)
                setConfirming(false)
                setAlsoCloud(false)
              }}
            >
              {t('settings.deleteConfirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
