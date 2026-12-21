import { Loader2, Mic, Square } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/** One round record / stop button: a single focusable element, so Space toggles it in place. */
export function RecordButton({
  recording,
  starting = false,
  level,
  timer,
  disabled,
  startTestId = 'practice-record',
  stopTestId = 'practice-stop',
  compact = false,
  onStart,
  onStop,
}: {
  recording: boolean
  /** The microphone is opening: nothing said yet would be recorded. */
  starting?: boolean
  level: number
  timer: string
  disabled: boolean
  startTestId?: string
  stopTestId?: string
  /** A smaller button, where the screen needs the height for something else. */
  compact?: boolean
  onStart: () => void
  onStop: () => void
}) {
  const { t } = useTranslation()
  const label = t(
    recording ? 'ds.recorder.stop' : starting ? 'ds.recorder.starting' : 'ds.recorder.start',
  )
  return (
    <div className={cn('flex flex-col items-center', compact ? 'gap-1' : 'gap-3 py-2')}>
      <div className="relative">
        {recording && (
          <span
            aria-hidden="true"
            data-testid="recorder-level"
            className="bg-accent/25 absolute inset-0 rounded-full transition-transform duration-100"
            style={{ transform: `scale(${1 + Math.min(1, level) * 0.7})` }}
          />
        )}
        <Button
          variant={recording ? 'live' : 'default'}
          // Not `disabled` while starting, so the button keeps focus and Space can then stop.
          disabled={disabled && !starting}
          aria-disabled={starting || undefined}
          aria-label={label}
          data-testid={recording ? stopTestId : startTestId}
          onClick={recording ? onStop : starting ? undefined : onStart}
          className={cn(
            'relative rounded-full shadow-md',
            compact
              ? "size-14 [&_svg:not([class*='size-'])]:size-6"
              : "size-20 [&_svg:not([class*='size-'])]:size-8",
          )}
        >
          {recording ? (
            <Square />
          ) : starting ? (
            <Loader2 className="motion-safe:animate-spin" />
          ) : (
            <Mic />
          )}
        </Button>
      </div>
      <p
        className="text-muted-foreground text-sm font-medium tabular-nums"
        data-testid={recording ? 'recorder-timer' : undefined}
      >
        {recording ? timer : label}
      </p>
    </div>
  )
}
