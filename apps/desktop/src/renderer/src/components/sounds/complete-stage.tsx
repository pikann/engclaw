import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { RotateCcw } from 'lucide-react'
import { listenScore, type RunResult, type Sound, type SoundRun } from '@engclaw/game'
import { ChapterPanes } from '@/components/sounds/chapter-chrome'
import { SoundCard } from '@/components/sounds/sound-card'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { NewBestBadge, StarBurst, StarRating, StatTile } from '@/components/ui/game'

/** The passed chapter: the game's result card with this run's stars and numbers. */
export function CompleteStage({
  sound,
  run,
  result,
  next,
  newBest,
  saveFailed,
  onSaveRetry,
  onReplay,
}: {
  sound: Sound
  run: SoundRun
  result: RunResult
  next: Sound | null
  newBest: boolean
  saveFailed: boolean
  onSaveRetry: () => void
  onReplay: () => void
}) {
  const { t } = useTranslation()
  return (
    <ChapterPanes
      testId="sound-complete"
      label={t('screens.game.result')}
      side={
        <div className="bg-card space-y-4 rounded-xl border p-5">
          <h3 className="text-lg font-semibold" role="status">
            {t('ipaLearning.passedTitle', { sound: sound.ipa })}
          </h3>
          <div className="flex flex-col items-center gap-2">
            <StarBurst>
              <StarRating stars={result.stars} size="lg" reveal />
            </StarBurst>
            {newBest && <NewBestBadge />}
          </div>
          <div className="grid grid-cols-3 gap-3">
            <StatTile
              label={t('ipaLearning.stat.listening')}
              value={t('ipaLearning.ofTotal', { n: listenScore(run), total: run.rounds.length })}
            />
            <StatTile label={t('ipaLearning.stat.recordings')} value={String(result.attempts)} />
            <StatTile
              label={t('screens.game.avgScore')}
              value={String(Math.round(result.avgScore))}
            />
          </div>
          {result.stars < 3 && (
            <p className="text-muted-foreground text-sm">
              {t('ipaLearning.threeStars', { lines: run.words.length + 1 })}
            </p>
          )}
          {saveFailed && (
            <Alert
              className="border-warning bg-warning-soft text-warning-soft-foreground flex items-center gap-3"
              data-testid="sound-save-error"
            >
              <span className="flex-1">{t('ipaLearning.saveFailed')}</span>
              <Button size="sm" onClick={onSaveRetry}>
                {t('practice.retry')}
              </Button>
            </Alert>
          )}
          <div className="flex flex-wrap gap-2">
            {next && (
              <Button asChild data-testid="sound-to-next">
                <Link to={`/sounds/${next.id}`}>
                  {t('ipaLearning.nextSound', { sound: next.ipa })}
                </Link>
              </Button>
            )}
            <Button variant="outline" data-testid="sound-again" onClick={onReplay}>
              <RotateCcw />
              {t('screens.game.replay')}
            </Button>
            <Button asChild variant="outline">
              <Link to="/sounds" data-testid="sound-to-map">
                {t('screens.game.backToMap')}
              </Link>
            </Button>
          </div>
        </div>
      }
    >
      <SoundCard sound={sound} />
    </ChapterPanes>
  )
}
