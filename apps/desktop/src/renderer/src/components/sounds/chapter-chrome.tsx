import type { ReactNode } from 'react'
import { Check, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { SOUND_STAGES, type Sound, type SoundStage } from '@engclaw/game'
import { ResultSidebar, ResultSidebarBody } from '@/components/result-sidebar'
import { useWorldName } from '@/components/sounds/sound-text'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/** Same bar as a game chapter: the title, how far along, and the way out. */
export function ChapterHeader({
  sound,
  stage,
  tracker,
  onLeave,
}: {
  sound: Sound
  stage: SoundStage
  /** Progress within the current stage. */
  tracker?: ReactNode
  onLeave: () => void
}) {
  const { t } = useTranslation()
  const worldName = useWorldName()
  const at = stage === 'done' ? SOUND_STAGES.length : SOUND_STAGES.indexOf(stage)
  return (
    <header className="flex shrink-0 flex-wrap items-center gap-3 border-b px-6 py-3">
      <div className="min-w-0 flex-1">
        <h2 className="text-lg font-semibold">
          {t('ipaLearning.chapterTitle', { sound: sound.ipa })}
        </h2>
        <p className="text-muted-foreground text-xs">{worldName(sound.land)}</p>
      </div>
      <ol aria-label={t('ipaLearning.stages')} className="flex items-center gap-1 text-sm">
        {SOUND_STAGES.map((s, i) => (
          <li
            key={s}
            aria-current={i === at ? 'step' : undefined}
            data-testid={`sound-stage-${s}`}
            data-done={i < at || undefined}
            className={cn(
              'flex items-center gap-1 rounded-full px-2.5 py-0.5',
              i === at ? 'bg-primary-soft font-medium' : 'text-muted-foreground',
            )}
          >
            {i < at && <Check aria-hidden="true" className="text-success size-3.5" />}
            {t(`ipaLearning.stage.${s}`)}
          </li>
        ))}
      </ol>
      {tracker}
      <Button
        variant="ghost"
        size="icon"
        aria-label={t('screens.game.leave')}
        data-testid="sound-leave"
        onClick={onLeave}
      >
        <X />
      </Button>
    </header>
  )
}

/** The game chapter's two panes: the task on the left, what happened on the right. */
export function ChapterPanes({
  testId,
  label,
  side,
  children,
}: {
  testId: string
  label: string
  side: ReactNode
  children: ReactNode
}) {
  return (
    <div
      className="flex min-h-0 flex-1 flex-col overflow-auto lg:flex-row lg:overflow-hidden"
      data-testid={testId}
    >
      <div className="space-y-4 p-6 lg:flex-1 lg:overflow-auto">{children}</div>
      <ResultSidebar label={label} className="border-t lg:w-112 lg:shrink-0 lg:border-t-0">
        <ResultSidebarBody>
          <div className="space-y-4 pt-4">{side}</div>
        </ResultSidebarBody>
      </ResultSidebar>
    </div>
  )
}

/** The dashed box of the right pane while there is nothing to show yet. */
export function EmptyResult({ children }: { children: ReactNode }) {
  return (
    <p className="text-muted-foreground rounded-xl border border-dashed p-8 text-center text-sm">
      {children}
    </p>
  )
}
