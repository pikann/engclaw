import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Download,
  FileUp,
  HardDrive,
  Pause,
  Play,
  Search,
  WifiOff,
  X,
} from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Alert } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { LogoLockup } from '@/components/ui/logo'
import { Progress } from '@/components/ui/progress'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { cn } from '@/lib/utils'

export type OnboardingStep = 'languages' | 'models' | 'dictionary'

export type LanguagesState = 'default' | 'mandarin' | 'noResults'
export type ModelsState =
  | 'loading'
  | 'missing'
  | 'downloading'
  | 'paused'
  | 'offline'
  | 'failed'
  | 'lowDisk'
  | 'unwritable'
  | 'ready'
  | 'outdated'
  | 'lowDiskUpdate'
export type DictionaryState =
  | 'loading'
  | 'available'
  | 'more'
  | 'noPack'
  | 'mandarin'
  | 'downloading'
  | 'offline'
  | 'failed'
  | 'lowDisk'
  | 'importing'
  | 'importFailed'
  | 'imported'
  | 'ready'
export type DoneState = 'done' | 'downloading' | 'skipped'

const ALL_STEPS: readonly OnboardingStep[] = ['languages', 'models', 'dictionary']

/** Sample picker rows. Endonyms are data (ENGC-131), not translated strings. */
const LANGUAGES = [
  { code: 'en', endonym: 'English', machine: false },
  { code: 'vi', endonym: 'Tiếng Việt', machine: false },
  { code: 'es', endonym: 'Español', machine: true },
  { code: 'pt-BR', endonym: 'Português (Brasil)', machine: true },
  { code: 'fr', endonym: 'Français', machine: true },
  { code: 'de', endonym: 'Deutsch', machine: true },
  { code: 'ja', endonym: '日本語', machine: true },
  { code: 'ko', endonym: '한국어', machine: true },
  { code: 'zh-CN', endonym: '简体中文', machine: true },
] as const

/** Radio-style choice rows built on the existing toggle group. */
const CHOICE =
  'h-auto w-full min-w-0 shrink items-start justify-start gap-3 rounded-lg bg-card px-3 py-2.5 text-start whitespace-normal data-[state=on]:border-primary'

/**
 * Full-window setup frame: no sidebar, the step indicator of a chapter header, a centred column
 * that scrolls on its own and a footer that stays in view.
 */
function Frame({
  steps = ALL_STEPS,
  at,
  title,
  body,
  back,
  actions,
  dir,
  children,
}: {
  steps?: readonly OnboardingStep[]
  /** Current step, or `done` after the last one. */
  at: OnboardingStep | 'done'
  title: string
  body?: string
  back?: boolean
  actions: ReactNode
  dir: 'ltr' | 'rtl'
  children: ReactNode
}) {
  const { t } = useTranslation()
  const headingId = useId()
  const index = at === 'done' ? steps.length : steps.indexOf(at)
  return (
    <div dir={dir} className="bg-background text-foreground flex h-full flex-col">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b px-6 py-3">
        <LogoLockup size="sm" />
        <ol aria-label={t('screens.onboarding.steps')} className="flex flex-wrap gap-1 text-sm">
          {steps.map((s, i) => (
            <li
              key={s}
              aria-current={i === index ? 'step' : undefined}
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
            <h3 id={headingId} className="text-xl font-semibold">
              {title}
            </h3>
            {body && <p className="text-muted-foreground text-sm">{body}</p>}
          </div>
          {children}
        </div>
      </div>
      <footer className="shrink-0 border-t px-6 py-3">
        <div className="mx-auto flex w-full max-w-2xl flex-wrap items-center justify-between gap-2">
          <div>{back && <Button variant="ghost">{t('screens.onboarding.back')}</Button>}</div>
          <div className="flex flex-wrap justify-end gap-2">{actions}</div>
        </div>
      </footer>
    </div>
  )
}

function Tone({
  tone,
  icon: Icon = AlertTriangle,
  children,
}: {
  tone: 'warning' | 'error'
  icon?: typeof AlertTriangle
  children: ReactNode
}) {
  return (
    <Alert
      className={cn(
        'flex gap-2',
        tone === 'warning'
          ? 'border-warning bg-warning-soft text-warning-soft-foreground'
          : 'border-destructive bg-destructive-soft text-destructive-soft-foreground',
      )}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 space-y-2">{children}</div>
    </Alert>
  )
}

function Transfer({ label, percent, detail }: { label: string; percent: number; detail: string }) {
  return (
    <div className="space-y-1.5">
      <Progress value={percent} aria-label={label} />
      <p className="text-muted-foreground flex justify-between gap-2 text-xs tabular-nums">
        <span>{detail}</span>
        <span>{percent}%</span>
      </p>
    </div>
  )
}

export function LanguagesStep({ state, dir }: { state: LanguagesState; dir: 'ltr' | 'rtl' }) {
  const { t, i18n } = useTranslation()
  const appId = useId()
  const learnId = useId()
  const names = new Intl.DisplayNames([i18n.resolvedLanguage === 'vi' ? 'vi' : 'en'], {
    type: 'language',
  })
  const selected = i18n.resolvedLanguage === 'vi' ? 'vi' : 'en'
  return (
    <Frame
      at="languages"
      dir={dir}
      title={t('screens.onboarding.languages.title')}
      body={t('screens.onboarding.languages.body')}
      actions={
        <>
          <Button variant="outline">{t('screens.onboarding.skip')}</Button>
          <Button>{t('screens.onboarding.continue')}</Button>
        </>
      }
    >
      <div className="grid grid-cols-1 items-start gap-6 sm:grid-cols-2">
        <section aria-labelledby={appId} className="min-w-0 space-y-2">
          <h4 id={appId} className="text-sm font-medium">
            {t('screens.onboarding.languages.app')}
          </h4>
          <div className="relative">
            <Search
              aria-hidden="true"
              className="text-muted-foreground absolute start-3 top-2.5 size-4"
            />
            <Input
              type="search"
              className="ps-9"
              aria-label={t('screens.onboarding.languages.search')}
              placeholder={t('screens.onboarding.languages.search')}
              defaultValue={state === 'noResults' ? 'qwerty' : ''}
            />
          </div>
          {state === 'noResults' ? (
            <p role="status" className="text-muted-foreground px-1 py-3 text-sm">
              {t('screens.onboarding.languages.noResults')}
            </p>
          ) : (
            <div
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
                defaultValue={selected}
                aria-labelledby={appId}
                className="w-full flex-col items-stretch"
              >
                {LANGUAGES.map((l) => (
                  <ToggleGroupItem
                    key={l.code}
                    value={l.code}
                    className="group/lang h-auto w-full shrink justify-start gap-2 py-1.5 text-start whitespace-normal"
                  >
                    <span className="min-w-0 flex-1">
                      <span lang={l.code} className="block">
                        {l.endonym}
                      </span>
                      <span className="text-muted-foreground block text-xs font-normal">
                        {names.of(l.code)}
                        {l.machine && ` · ${t('screens.onboarding.languages.machine')}`}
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
          <h4 id={learnId} className="text-sm font-medium">
            {t('screens.onboarding.languages.learn')}
          </h4>
          <ToggleGroup
            type="single"
            dir={dir}
            variant="outline"
            orientation="vertical"
            spacing={2}
            defaultValue={state === 'mandarin' ? 'zh' : 'en'}
            aria-labelledby={learnId}
            className="w-full flex-col items-stretch"
          >
            {(['en', 'zh'] as const).map((code) => (
              <ToggleGroupItem key={code} value={code} className={cn(CHOICE, 'group/learn')}>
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
          <p className="text-muted-foreground text-xs">
            {t('screens.onboarding.languages.follow')}
          </p>
        </section>
      </div>
    </Frame>
  )
}

type RowStatus = 'new' | 'installed' | 'update' | 'replace' | 'downloading'

/** Sizes are those of the current model catalog (and the v0.4.1 files they replace). */
const MODEL_ROWS = {
  en: [
    { key: 'phone', size: '1.26 GB', license: 'Apache-2.0' },
    { key: 'asr', size: '142 MB', license: 'MIT' },
    { key: 'voice', size: '93 MB', license: 'Apache-2.0' },
  ],
} as const

function modelStatus(state: ModelsState, key: 'phone' | 'asr' | 'voice'): RowStatus {
  if (state === 'ready') return 'installed'
  if (state === 'outdated' || state === 'lowDiskUpdate')
    return key === 'phone' ? 'installed' : key === 'asr' ? 'replace' : 'update'
  if ((state === 'downloading' || state === 'paused') && key === 'phone') return 'downloading'
  return 'new'
}

const STATUS_TONE: Record<RowStatus, string> = {
  new: '',
  downloading: '',
  installed: 'bg-success-soft text-success-soft-foreground',
  update: 'border-warning bg-warning-soft text-warning-soft-foreground',
  replace: 'border-warning bg-warning-soft text-warning-soft-foreground',
}

export function ModelsStep({
  state,
  upgrade,
  dir,
}: {
  state: ModelsState
  /** The short flow shown to someone who already uses the app. */
  upgrade?: boolean
  dir: 'ltr' | 'rtl'
}) {
  const { t } = useTranslation()
  const update = state === 'outdated' || state === 'lowDiskUpdate'
  const busy = state === 'downloading' || state === 'paused'
  const blocked = state === 'lowDisk' || state === 'unwritable' || state === 'loading'
  const size = update ? '235 MB' : '1.50 GB'
  const free =
    state === 'lowDisk' ? '0.8 GB' : state === 'lowDiskUpdate' ? '120 MB' : ('84 GB' as const)
  const skip = (
    <Button variant="outline">
      {t(upgrade ? 'screens.onboarding.notNow' : 'screens.onboarding.skip')}
    </Button>
  )
  const actions =
    state === 'ready' ? (
      <Button>{t('screens.onboarding.continue')}</Button>
    ) : busy ? (
      <>
        <Button variant="outline">
          {state === 'paused' ? <Play /> : <Pause />}
          {t(state === 'paused' ? 'models.dl.resume' : 'models.dl.pause')}
        </Button>
        <Button>{t('screens.onboarding.continue')}</Button>
      </>
    ) : (
      <>
        {skip}
        <Button disabled={blocked}>
          {state === 'failed' || state === 'offline' ? (
            t('screens.onboarding.retry')
          ) : (
            <>
              <Download />
              {state === 'lowDiskUpdate'
                ? t('screens.onboarding.models.removeFirst')
                : update
                  ? t('screens.launcher.update', { size })
                  : t('models.dl.start', { size })}
            </>
          )}
        </Button>
      </>
    )
  return (
    <Frame
      at="models"
      dir={dir}
      steps={upgrade ? ['models', 'dictionary'] : ALL_STEPS}
      back={!upgrade}
      title={t(
        update ? 'screens.onboarding.models.updateTitle' : 'screens.onboarding.models.title',
      )}
      body={t(update ? 'screens.onboarding.models.updateBody' : 'screens.onboarding.models.body')}
      actions={actions}
    >
      {state === 'loading' ? (
        <div className="space-y-2" aria-busy="true">
          <p role="status" className="sr-only">
            {t('screens.onboarding.models.checking')}
          </p>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-12 rounded-lg" />
          ))}
        </div>
      ) : (
        <>
          <div className="bg-card rounded-xl border px-4 py-1 shadow-xs">
            <Table className="w-full text-sm">
              <TableCaption className="sr-only">{t('screens.models.tableCaption')}</TableCaption>
              <TableHeader>
                <TableRow className="text-muted-foreground text-xs">
                  {(['colModel', 'colFor', 'colSize'] as const).map((c) => (
                    <TableHead key={c} scope="col" className="h-auto px-0 py-2 pe-3 text-start">
                      {t(`screens.models.${c}`)}
                    </TableHead>
                  ))}
                  <TableHead scope="col" className="h-auto px-0 py-2 text-end">
                    {t('screens.onboarding.models.status')}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {MODEL_ROWS.en.map((m) => {
                  const status = modelStatus(state, m.key)
                  return (
                    <TableRow key={m.key}>
                      <TableCell className="px-0 py-2 pe-3 whitespace-normal">
                        <span className="block">{t(`screens.models.name.${m.key}`)}</span>
                        <span className="text-muted-foreground block text-xs">{m.license}</span>
                      </TableCell>
                      <TableCell className="text-muted-foreground px-0 py-2 pe-3 whitespace-normal">
                        {t(`screens.models.for.${m.key}`)}
                      </TableCell>
                      <TableCell className="px-0 py-2 pe-3 tabular-nums">{m.size}</TableCell>
                      <TableCell className="px-0 py-2 text-end whitespace-normal">
                        <Badge
                          variant="outline"
                          className={cn('whitespace-normal', STATUS_TONE[status])}
                        >
                          {t(`screens.onboarding.models.row.${status}`)}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
          {update && (
            <p className="text-sm">
              {t('screens.onboarding.models.frees', { download: size, freed: '1.59 GB' })}
            </p>
          )}
          <p className="text-muted-foreground flex flex-wrap items-center gap-x-3 text-sm">
            <HardDrive className="size-4" aria-hidden="true" />
            <span className="font-mono">~/Engclaw/models</span>
            <span>{t('models.dl.free', { size: free })}</span>
            <Button variant="link" size="xs" className="px-0" disabled={busy}>
              {t('models.changeFolder')}
            </Button>
          </p>
        </>
      )}
      {state === 'lowDisk' && (
        <Tone tone="warning">
          <p>{t('models.dl.folderNoSpace', { free, needed: size })}</p>
        </Tone>
      )}
      {state === 'lowDiskUpdate' && (
        <Tone tone="warning">
          <p>{t('screens.onboarding.models.lowDiskUpdate')}</p>
        </Tone>
      )}
      {state === 'unwritable' && (
        <Tone tone="error">
          <p>{t('models.dl.folderNotWritable', { dir: '/Volumes/Backup/models' })}</p>
        </Tone>
      )}
      {state === 'offline' && (
        <Tone tone="error" icon={WifiOff}>
          <p>{t('screens.models.offline')}</p>
        </Tone>
      )}
      {state === 'failed' && (
        <Tone tone="error">
          <p>{t('models.error.CHECKSUM')}</p>
        </Tone>
      )}
      {(busy || state === 'offline' || state === 'failed') && (
        <Transfer
          label={t('models.dl.progressLabel')}
          percent={62}
          detail={
            state === 'paused'
              ? t('models.dl.paused')
              : t('models.progress', { received: '930 MB', total: '1.50 GB' })
          }
        />
      )}
      {busy && (
        <p className="text-muted-foreground text-xs">{t('screens.onboarding.models.background')}</p>
      )}
      {state === 'ready' && <Ready text={t('screens.onboarding.models.ready')} />}
    </Frame>
  )
}

function Ready({ text }: { text: string }) {
  return (
    <p
      role="status"
      className="bg-success-soft text-success-soft-foreground flex items-center gap-2 rounded-md p-3 text-sm"
    >
      <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
      {text}
    </p>
  )
}

interface Dictionary {
  id: string
  name: string
  line: string
  meta: string
  badge?: string
  /** Megabytes still to download; 0 when it is already on this computer. */
  download: number
}

/**
 * One installed or downloadable dictionary. As on a Kindle, several can be in use; the default
 * answers first and the lookup can switch to the others.
 */
function DictionaryRow({
  dictionary,
  on,
  isDefault,
  only,
  onToggle,
  onDefault,
}: {
  dictionary: Dictionary
  on: boolean
  isDefault: boolean
  /** The last one in use cannot be switched off. */
  only: boolean
  onToggle: (on: boolean) => void
  onDefault: () => void
}) {
  const { t } = useTranslation()
  const nameId = useId()
  const k = 'screens.onboarding.dictionary'
  return (
    <li
      className={cn(
        'bg-card flex flex-wrap items-start gap-3 rounded-lg border p-3',
        isDefault && 'border-primary bg-primary-soft',
      )}
    >
      {/* The switch moves its thumb left to right until the shared components mirror (ENGC-141). */}
      <Switch
        dir="ltr"
        className="mt-0.5"
        checked={on}
        disabled={on && only}
        onCheckedChange={onToggle}
        aria-labelledby={nameId}
      />
      <div className="min-w-0 flex-1 basis-60 space-y-0.5">
        <p className="flex flex-wrap items-center gap-2 text-sm">
          <span id={nameId} className="font-semibold">
            {dictionary.name}
          </span>
          {dictionary.badge && <Badge variant="secondary">{dictionary.badge}</Badge>}
        </p>
        <p className="text-sm">{dictionary.line}</p>
        <p className="text-muted-foreground text-xs">{dictionary.meta}</p>
      </div>
      {isDefault ? (
        <Badge>{t(`${k}.default`)}</Badge>
      ) : (
        on && (
          <Button
            variant="outline"
            size="xs"
            aria-label={t(`${k}.setDefaultFor`, { name: dictionary.name })}
            onClick={onDefault}
          >
            {t(`${k}.setDefault`)}
          </Button>
        )
      )}
    </li>
  )
}

export function DictionaryStep({
  state,
  upgrade,
  dir,
}: {
  state: DictionaryState
  upgrade?: boolean
  dir: 'ltr' | 'rtl'
}) {
  const { t, i18n } = useTranslation()
  const listId = useId()
  const moreId = useId()
  const k = 'screens.onboarding.dictionary'
  const names = new Intl.DisplayNames([i18n.resolvedLanguage === 'vi' ? 'vi' : 'en'], {
    type: 'language',
  })
  const learning = state === 'mandarin' ? 'zh' : 'en'
  const noPack = state === 'noPack'
  // The sample shows a Vietnamese pack; "no pack" shows a language without open data.
  const target = names.of(noPack ? 'fa' : 'vi')!
  const source = names.of(learning)!
  const pair = (to: string) => t(`${k}.pair`, { from: source, to })
  const toDownload = (id: string, language: string, size: number): Dictionary => ({
    id,
    name: pair(language),
    line: t(`${k}.packLine`, { language }),
    meta: `${size} MB · CC BY-SA 4.0`,
    download: size,
  })

  const pack: Dictionary = {
    ...toDownload('pack', target, 18),
    badge: t(`${k}.recommended`),
    ...(state === 'ready' && { meta: `${t(`${k}.downloaded`)} · CC BY-SA 4.0`, download: 0 }),
  }
  const builtIn: Dictionary = {
    id: 'builtIn',
    name: pair(names.of('en')!),
    line: t(learning === 'zh' ? `${k}.builtInZh` : `${k}.builtInEn`),
    meta: `${t(`${k}.included`)} · ${learning === 'zh' ? 'CC BY-SA 4.0' : 'CC BY 4.0'}`,
    download: 0,
  }
  const imported: Dictionary = {
    id: 'imported',
    name: 'My learner dictionary',
    line: pair(target),
    meta: 'StarDict · 64 MB',
    badge: t(`${k}.imported`),
    download: 0,
  }
  const suggested = [
    ...(state === 'imported' ? [imported] : []),
    ...(noPack ? [] : [pack]),
    builtIn,
  ]
  const others = [toDownload('fr', names.of('fr')!, 22), toDownload('ja', names.of('ja')!, 15)]

  const [more, setMore] = useState(state === 'more')
  const [inUse, setInUse] = useState(() => suggested.map((d) => d.id))
  const [preferred, setPreferred] = useState(() => suggested[0]!.id)
  const all = [...suggested, ...others]
  const size = all.filter((d) => inUse.includes(d.id)).reduce((sum, d) => sum + d.download, 0)
  const row = (d: Dictionary) => (
    <DictionaryRow
      key={d.id}
      dictionary={d}
      on={inUse.includes(d.id)}
      isDefault={preferred === d.id}
      only={inUse.length === 1}
      onDefault={() => setPreferred(d.id)}
      onToggle={(on) => {
        const next = on ? [...inUse, d.id] : inUse.filter((id) => id !== d.id)
        setInUse(next)
        // Switching off the default passes it to the next one in the list.
        if (!next.includes(preferred))
          setPreferred(all.find((x) => next.includes(x.id))?.id ?? preferred)
      }}
    />
  )

  const downloads = size > 0 && state !== 'downloading' && state !== 'importing'
  const skip = (
    <Button variant="outline">
      {t(upgrade ? 'screens.onboarding.notNow' : 'screens.onboarding.skip')}
    </Button>
  )
  const actions =
    state === 'offline' || state === 'failed' ? (
      <>
        {skip}
        <Button>{t('screens.onboarding.retry')}</Button>
      </>
    ) : (
      <>
        {skip}
        <Button
          disabled={
            state === 'loading' || state === 'importing' || (state === 'lowDisk' && size > 0)
          }
        >
          {downloads ? (
            <>
              <Download />
              {t(`${k}.download`, { size: `${size} MB` })}
            </>
          ) : (
            t('screens.onboarding.continue')
          )}
        </Button>
      </>
    )
  return (
    <Frame
      at="dictionary"
      dir={dir}
      steps={upgrade ? ['models', 'dictionary'] : ALL_STEPS}
      back
      title={t(`${k}.title`)}
      body={t(`${k}.body`)}
      actions={actions}
    >
      {state === 'loading' ? (
        <div className="space-y-2" aria-busy="true">
          <p role="status" className="sr-only">
            {t(`${k}.loading`)}
          </p>
          {[0, 1].map((i) => (
            <Skeleton key={i} className="h-20 rounded-lg" />
          ))}
        </div>
      ) : (
        <>
          {noPack && (
            <p role="status" className="bg-muted rounded-md p-3 text-sm">
              {t(`${k}.noPack`, { pair: pair(target) })}
            </p>
          )}
          <section aria-labelledby={listId} className="space-y-2">
            <h4 id={listId} className="text-sm font-medium">
              {t(`${k}.forWords`, { language: source })}
            </h4>
            <ul className="space-y-2">{suggested.map(row)}</ul>
          </section>
          <Button
            variant="link"
            size="sm"
            className="px-0"
            aria-expanded={more}
            aria-controls={moreId}
            onClick={() => setMore(!more)}
          >
            {t(`${k}.more`)}
          </Button>
          {more && (
            <div id={moreId} className="space-y-2">
              <Input
                type="search"
                aria-label={t(`${k}.moreSearch`)}
                placeholder={t(`${k}.moreSearch`)}
              />
              <ul aria-label={t(`${k}.more`)} className="space-y-2">
                {others.map(row)}
              </ul>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-dashed p-3">
            <FileUp className="text-muted-foreground size-5 shrink-0" aria-hidden="true" />
            <div className="min-w-0 flex-1 basis-60">
              <p className="text-sm font-medium">{t(`${k}.importTitle`)}</p>
              <p className="text-muted-foreground text-xs">{t(`${k}.importFormats`)}</p>
            </div>
            <Button variant="outline" size="sm" disabled={state === 'importing'}>
              {t(`${k}.chooseFile`)}
            </Button>
          </div>
        </>
      )}
      {state === 'importing' && (
        <div className="flex items-end gap-2">
          <div className="min-w-0 flex-1">
            <Transfer
              label={t(`${k}.importProgress`)}
              percent={40}
              detail={t(`${k}.importingFile`, { file: 'learner-dictionary.ifo' })}
            />
          </div>
          <Button variant="ghost" size="icon-sm" aria-label={t('models.cancel')}>
            <X />
          </Button>
        </div>
      )}
      {state === 'importFailed' && (
        <Tone tone="error">
          <p>{t(`${k}.protected`, { file: 'dictionary.mobi' })}</p>
        </Tone>
      )}
      {state === 'downloading' && (
        <Transfer
          label={t('models.dl.progressLabel')}
          percent={62}
          detail={t('models.progress', { received: '11 MB', total: '18 MB' })}
        />
      )}
      {state === 'offline' && (
        <Tone tone="error" icon={WifiOff}>
          <p>{t(`${k}.offline`)}</p>
        </Tone>
      )}
      {state === 'failed' && (
        <Tone tone="error">
          <p>{t('models.error.NETWORK')}</p>
        </Tone>
      )}
      {state === 'lowDisk' && (
        <Tone tone="warning">
          <p>{t('models.dl.folderNoSpace', { free: '9 MB', needed: '18 MB' })}</p>
        </Tone>
      )}
      {state === 'ready' && <Ready text={t(`${k}.ready`)} />}
    </Frame>
  )
}

export function DoneStep({ state, dir }: { state: DoneState; dir: 'ltr' | 'rtl' }) {
  const { t, i18n } = useTranslation()
  const names = new Intl.DisplayNames([i18n.resolvedLanguage === 'vi' ? 'vi' : 'en'], {
    type: 'language',
  })
  const k = 'screens.onboarding.done'
  const app = i18n.resolvedLanguage === 'vi' ? 'Tiếng Việt' : 'English'
  const rows = [
    { key: 'app', value: app, ok: true },
    { key: 'learn', value: t('learning.en'), ok: true },
    {
      key: 'models',
      value: t(`${k}.models.${state}`),
      ok: state === 'done',
    },
    {
      key: 'dictionary',
      value: t(`${k}.dictionaries.${state === 'skipped' ? 'one' : 'more'}`, {
        name: t('screens.onboarding.dictionary.pair', {
          from: names.of('en'),
          to: names.of(state === 'skipped' ? 'en' : 'vi'),
        }),
        n: 1,
      }),
      ok: true,
    },
  ] as const
  return (
    <Frame
      at="done"
      dir={dir}
      title={t(`${k}.title`)}
      body={t(`${k}.body`)}
      actions={<Button>{t(`${k}.home`)}</Button>}
    >
      <dl className="bg-card divide-border divide-y rounded-xl border shadow-xs">
        {rows.map((r) => (
          <div key={r.key} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">
            <dt className="text-muted-foreground w-40 text-sm">{t(`${k}.row.${r.key}`)}</dt>
            <dd className="flex min-w-0 flex-1 basis-48 items-center gap-2 text-sm font-medium">
              {r.ok ? (
                <CheckCircle2 aria-hidden="true" className="text-success size-4 shrink-0" />
              ) : (
                <Download aria-hidden="true" className="text-muted-foreground size-4 shrink-0" />
              )}
              <span className="min-w-0 wrap-break-word">{r.value}</span>
            </dd>
          </div>
        ))}
      </dl>
      {state === 'downloading' && (
        <Transfer
          label={t('models.dl.progressLabel')}
          percent={62}
          detail={t('models.progress', { received: '930 MB', total: '1.50 GB' })}
        />
      )}
    </Frame>
  )
}
