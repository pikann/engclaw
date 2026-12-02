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
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { formatBytes } from '@/lib/format'
import { cn } from '@/lib/utils'

export type LauncherFeature =
  'practice' | 'shadowing' | 'converse' | 'game' | 'sounds' | 'dictionary'

/** The one thing that needs the user's attention; offline wins over the model notices. */
export type LauncherNotice =
  | { kind: 'offline' }
  | { kind: 'downloading'; percent: number }
  | { kind: 'missing'; downloadBytes: number }
  | { kind: 'update'; downloadBytes: number; freedBytes: number }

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

function Notice({ notice, onDownload }: { notice: LauncherNotice; onDownload?: () => void }) {
  const { t } = useTranslation()
  const { kind } = notice
  const Icon = kind === 'offline' ? WifiOff : kind === 'update' ? AlertTriangle : Download
  const text =
    notice.kind === 'update' && notice.freedBytes > 0
      ? t('screens.launcher.notice.updateFrees', { size: formatBytes(notice.freedBytes) })
      : t(`screens.launcher.notice.${kind}`)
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
      <p className="min-w-0 flex-1 basis-60">{text}</p>
      {notice.kind === 'downloading' && (
        <div className="flex w-48 items-center gap-2">
          <Progress value={notice.percent} aria-label={t('models.dl.progressLabel')} />
          <span className="text-muted-foreground text-xs tabular-nums">{notice.percent}%</span>
        </div>
      )}
      {(notice.kind === 'missing' || notice.kind === 'update') && (
        <Button size="sm" data-testid="launcher-download" onClick={onDownload}>
          <Download />
          {t(notice.kind === 'missing' ? 'models.dl.start' : 'screens.launcher.update', {
            size: formatBytes(notice.downloadBytes),
          })}
        </Button>
      )}
    </div>
  )
}

/** Home: pick a feature; anything else shows only when it needs action (ENGC-219). */
export function HomeLauncher({
  data,
  onDownload,
}: {
  data: LauncherData
  onDownload?: () => void
}) {
  const { t } = useTranslation()
  const headingId = useId()
  const features = FEATURES.filter((f) => data.learning === 'en' || !ENGLISH_ONLY.includes(f.key))
  return (
    <div className="@container mx-auto w-full max-w-5xl space-y-4" data-testid="home">
      {data.notice && <Notice notice={data.notice} onDownload={onDownload} />}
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
