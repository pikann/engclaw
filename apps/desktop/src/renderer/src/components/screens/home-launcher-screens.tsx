import {
  AlertTriangle,
  BookOpen,
  Download,
  Gamepad2,
  type LucideIcon,
  MessageCircle,
  Mic,
  Play,
  Speech,
  WifiOff,
} from 'lucide-react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import type { LearningLanguage } from '@engclaw/ipc-contract'
import { AppShell, layoutOf } from '@/components/screens/shell'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { cn } from '@/lib/utils'

export type LauncherFeature =
  'practice' | 'shadowing' | 'converse' | 'game' | 'sounds' | 'dictionary'

/** The one thing that needs the user's attention; offline wins over the model notices. */
export type LauncherNotice = 'offline' | 'missing' | 'update' | 'downloading'

/** Same order as the sidebar. */
const FEATURES: { key: LauncherFeature; icon: LucideIcon }[] = [
  { key: 'practice', icon: Mic },
  { key: 'shadowing', icon: Play },
  { key: 'converse', icon: MessageCircle },
  { key: 'game', icon: Gamepad2 },
  { key: 'sounds', icon: Speech },
  { key: 'dictionary', icon: BookOpen },
]

const ENGLISH_ONLY: readonly LauncherFeature[] = ['game', 'sounds']
const NEEDS_INTERNET: readonly LauncherFeature[] = ['shadowing', 'converse']

export interface LauncherData {
  learning: LearningLanguage
  notice: LauncherNotice | null
  offline: boolean
  /** True when Converse has no AI provider to talk to. */
  noProvider: boolean
}

function Notice({ kind }: { kind: LauncherNotice }) {
  const { t } = useTranslation()
  const Icon = kind === 'offline' ? WifiOff : kind === 'update' ? AlertTriangle : Download
  return (
    <div
      role="status"
      data-testid={`launcher-notice-${kind}`}
      className={cn(
        'flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border p-3 text-sm',
        kind === 'downloading'
          ? 'bg-card'
          : 'border-warning bg-warning-soft text-warning-soft-foreground',
      )}
    >
      <Icon className="size-4 shrink-0" aria-hidden="true" />
      <p className="min-w-0 flex-1 basis-60">{t(`screens.launcher.notice.${kind}`)}</p>
      {kind === 'downloading' && (
        <div className="flex w-48 items-center gap-2">
          <Progress value={62} aria-label={t('models.dl.progressLabel')} />
          <span className="text-muted-foreground text-xs tabular-nums">62%</span>
        </div>
      )}
      {kind === 'missing' && (
        <Button size="sm">
          <Download />
          {t('models.dl.start', { size: '1.50 GB' })}
        </Button>
      )}
      {kind === 'update' && (
        <Button size="sm">
          <Download />
          {t('screens.launcher.update', { size: '235 MB' })}
        </Button>
      )}
    </div>
  )
}

/** Proposed Home (ENGC-219): pick a feature; anything else shows only when it needs action. */
export function HomeLauncher({ data }: { data: LauncherData }) {
  const { t } = useTranslation()
  const headingId = useId()
  const features = FEATURES.filter((f) => data.learning === 'en' || !ENGLISH_ONLY.includes(f.key))
  return (
    <div className="@container mx-auto w-full max-w-5xl space-y-4" data-testid="home-launcher">
      {data.notice && <Notice kind={data.notice} />}
      <h2 id={headingId} className="text-2xl font-semibold">
        {t('screens.launcher.title')}
      </h2>
      <ul
        aria-labelledby={headingId}
        className={cn(
          'grid grid-cols-1 gap-3 @md:grid-cols-2',
          features.length > 4 && '@2xl:grid-cols-3',
        )}
      >
        {features.map(({ key, icon: Icon }) => {
          const badge =
            data.offline && NEEDS_INTERNET.includes(key)
              ? 'needsInternet'
              : key === 'converse' && data.noProvider
                ? 'needsProvider'
                : null
          return (
            <li key={key} className="min-w-0">
              <Link
                to={`/${key}`}
                data-testid={`launcher-${key}`}
                className="bg-card hover:bg-primary-soft focus-visible:border-ring focus-visible:ring-ring/50 flex h-full min-h-32 flex-col items-start gap-2 rounded-xl border p-3.5 shadow-xs transition-colors outline-none focus-visible:ring-[3px]"
              >
                <span className="bg-primary-soft text-primary flex size-9 items-center justify-center rounded-lg">
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                <span className="block min-w-0 space-y-1">
                  <span className="block font-semibold wrap-break-word">
                    {t(`screens.shell.${key}`)}
                  </span>
                  <span className="text-muted-foreground block text-sm wrap-break-word">
                    {t(
                      data.learning === 'zh' && (key === 'practice' || key === 'dictionary')
                        ? `screens.launcher.line.${key}Zh`
                        : `screens.launcher.line.${key}`,
                    )}
                  </span>
                </span>
                {badge && (
                  <Badge
                    variant="outline"
                    className="border-warning bg-warning-soft text-warning-soft-foreground mt-auto max-w-full whitespace-normal"
                  >
                    {t(`screens.launcher.badge.${badge}`)}
                  </Badge>
                )}
              </Link>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

export type LauncherState =
  'ready' | 'missing' | 'update' | 'downloading' | 'offline' | 'noProvider' | 'mandarin'

/** Gallery wrapper: the proposed Home inside the static shell, one state per frame. */
export function HomeLauncherScreen({
  width,
  state,
  dir,
}: {
  width: number
  state: LauncherState
  dir: 'ltr' | 'rtl'
}) {
  const { t } = useTranslation()
  const mandarin = state === 'mandarin'
  const notice =
    state === 'missing' || state === 'update' || state === 'downloading' || state === 'offline'
      ? state
      : null
  return (
    <AppShell
      layout={layoutOf(width)}
      active="home"
      hidden={mandarin ? ['sounds', 'game'] : []}
      title={t('screens.shell.home')}
      modelsPercent={state === 'downloading' ? 62 : null}
      modelsMissing={state === 'missing'}
      provider={state === 'noProvider' ? null : 'gpt-5-mini'}
    >
      {/* Only the new content mirrors: the shell gets right-to-left support in ENGC-141. */}
      <div dir={dir} className="h-full overflow-auto p-6" data-testid="launcher-scroll">
        <HomeLauncher
          data={{
            learning: mandarin ? 'zh' : 'en',
            notice,
            offline: state === 'offline',
            noProvider: state === 'noProvider',
          }}
        />
      </div>
    </AppShell>
  )
}
