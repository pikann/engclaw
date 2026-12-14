import {
  AlertTriangle,
  BookOpen,
  Download,
  Gamepad2,
  Headphones,
  Languages,
  Layers,
  type LucideIcon,
  MessageCircle,
  Mic,
  Play,
  Speech,
  WifiOff,
  PenLine,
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
  | 'practice'
  | 'shadowing'
  | 'dictation'
  | 'converse'
  | 'game'
  | 'sounds'
  | 'translate'
  | 'writing'
  | 'dictionary'
  | 'flashcards'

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
  { key: 'dictation', icon: Headphones },
  { key: 'converse', icon: MessageCircle },
  { key: 'game', icon: Gamepad2 },
  { key: 'sounds', icon: Speech },
  { key: 'translate', icon: Languages },
  { key: 'writing', icon: PenLine },
  { key: 'dictionary', icon: BookOpen },
  { key: 'flashcards', icon: Layers },
]

const ENGLISH_ONLY: readonly LauncherFeature[] = ['game', 'sounds', 'writing']
const NEEDS_INTERNET: readonly LauncherFeature[] = ['shadowing', 'dictation', 'converse']
const NEEDS_PROVIDER: readonly LauncherFeature[] = ['converse', 'translate', 'writing']

export interface LauncherData {
  learning: LearningLanguage
  notice: LauncherNotice | null
  offline: boolean
  /** True when there is no AI provider for Converse and Translate. */
  noProvider: boolean
  /** Flashcards due today; nothing shows while unknown or zero. */
  flashcardsDue?: number | null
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
  // Seven or more cards sit four to a row, so each is tighter to keep Home from scrolling.
  const dense = features.length > 6
  return (
    <div
      className={cn('@container mx-auto w-full max-w-5xl space-y-4', dense && 'space-y-3')}
      data-testid="home"
    >
      {data.notice && <Notice notice={data.notice} onDownload={onDownload} />}
      <h2 id={headingId} className={cn('text-2xl font-semibold', dense && 'text-xl')}>
        {t('screens.launcher.title')}
      </h2>
      <ul
        aria-labelledby={headingId}
        className={cn(
          'grid grid-cols-1 gap-3 @md:grid-cols-2',
          features.length > 4 && '@2xl:grid-cols-3',
          // Four columns at most; with more than eight cards Home scrolls at the minimum window size.
          dense && '@3xl:grid-cols-4',
        )}
      >
        {features.map(({ key, icon: Icon }) => {
          const badge =
            data.offline && NEEDS_INTERNET.includes(key)
              ? 'needsInternet'
              : NEEDS_PROVIDER.includes(key) && data.noProvider
                ? 'needsProvider'
                : null
          return (
            <li key={key} className="min-w-0">
              <Link
                to={`/${key}`}
                data-testid={`launcher-${key}`}
                className={cn(
                  'bg-card hover:bg-primary-soft focus-visible:border-ring focus-visible:ring-ring/50 flex h-full min-h-32 flex-col items-start gap-2 rounded-xl border p-3.5 shadow-xs transition-colors outline-none focus-visible:ring-[3px]',
                  dense && 'gap-1 p-2.5',
                )}
              >
                <span
                  className={cn(
                    'bg-primary-soft text-primary flex size-9 items-center justify-center rounded-lg',
                    dense && 'size-8',
                  )}
                >
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                <span className="block min-w-0 space-y-1">
                  <span className={cn('block font-semibold wrap-break-word', dense && 'text-sm')}>
                    {t(`screens.shell.${key}`)}
                  </span>
                  <span
                    className={cn(
                      'text-muted-foreground block text-sm wrap-break-word',
                      dense && 'text-xs leading-snug',
                    )}
                  >
                    {t(
                      data.learning === 'zh' && (key === 'practice' || key === 'dictionary')
                        ? `screens.launcher.line.${key}Zh`
                        : `screens.launcher.line.${key}`,
                    )}
                  </span>
                </span>
                {key === 'flashcards' && !badge && (data.flashcardsDue ?? 0) > 0 && (
                  <Badge
                    variant="secondary"
                    className="mt-auto"
                    data-testid="launcher-flashcards-due"
                  >
                    {t('dict.deck.dueCount', { count: data.flashcardsDue ?? 0 })}
                  </Badge>
                )}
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
