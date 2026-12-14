import { Timer } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  WRITING_DRAFT_MAX_CHARS,
  WRITING_MAX_CHARS,
  WRITING_QUESTION_MAX_CHARS,
  WritingType,
} from '@engclaw/ipc-contract'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import type { WritingSession, WritingState } from '@/lib/writing-session'
import { cn } from '@/lib/utils'
import { countWords, WRITING_TASKS } from '../../../../shared/writing'

const clock = (ms: number): string => {
  const seconds = Math.ceil(ms / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

/** The exam's time for this task, counted down; it warns and never stops the writing. */
function ExamTimer({
  endsAt,
  minutes,
  onToggle,
}: {
  endsAt: number | null
  minutes: number
  onToggle: () => void
}) {
  const { t } = useTranslation()
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!endsAt) return
    setNow(Date.now())
    const tick = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(tick)
  }, [endsAt])
  const left = endsAt ? Math.max(0, endsAt - now) : null
  return (
    <span className="flex items-center gap-2">
      {left !== null && (
        <span
          role="timer"
          data-testid="writing-time-left"
          className={cn('text-sm tabular-nums', left === 0 && 'text-destructive font-semibold')}
        >
          {left === 0 ? t('writing.timeUp') : clock(left)}
        </span>
      )}
      <Button size="sm" variant="ghost" data-testid="writing-timer" onClick={onToggle}>
        <Timer />
        {endsAt ? t('writing.stopTimer') : t('writing.timer', { minutes })}
      </Button>
    </span>
  )
}

/** The type of writing, the question and the text itself. */
export function WritingEditor({
  state,
  session,
  blocked,
}: {
  state: WritingState
  session: WritingSession
  /** There is no AI provider to ask. */
  blocked: boolean
}) {
  const { t } = useTranslation()
  const ids = useId()
  const { type, question, figure, draft } = state
  const task = WRITING_TASKS[type]
  const words = countWords(draft)
  const over = draft.trim().length - WRITING_MAX_CHARS
  const canCheck = !blocked && !state.checking && !!draft.trim() && over <= 0
  const check = () => canCheck && void session.check()
  const suggests = type === 'task2' || type === 'general_task1'

  return (
    <div
      className="flex min-w-0 flex-col gap-3"
      onKeyDown={(e) => {
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
          e.preventDefault()
          check()
        }
      }}
    >
      <Select value={type} onValueChange={(v) => session.set({ type: WritingType.parse(v) })}>
        <SelectTrigger
          size="sm"
          className="max-w-full"
          data-testid="writing-type"
          aria-label={t('writing.type')}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {WritingType.options.map((option) => (
            <SelectItem key={option} value={option} data-testid={`writing-type-${option}`}>
              {t(`writing.types.${option}`)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor={`${ids}-question`} className="text-sm font-medium">
            {t(type === 'free' ? 'writing.topic' : 'writing.question')}
          </label>
          {suggests &&
            (state.suggesting ? (
              <Button size="xs" variant="outline" onClick={session.cancelSuggestion}>
                {t('translator.cancel')}
              </Button>
            ) : (
              <Button
                size="xs"
                variant="outline"
                data-testid="writing-suggest"
                disabled={blocked}
                onClick={() => void session.suggest()}
              >
                {t('writing.suggest')}
              </Button>
            ))}
        </div>
        <Textarea
          id={`${ids}-question`}
          dir="auto"
          data-testid="writing-question"
          className="max-h-40"
          maxLength={WRITING_QUESTION_MAX_CHARS}
          placeholder={type === 'free' ? '' : t('writing.questionPlaceholder')}
          value={question}
          onChange={(e) => session.set({ question: e.target.value })}
        />
        <div role="status">
          {state.suggesting && (
            <p className="text-muted-foreground text-sm">{t('translator.loading')}</p>
          )}
          {state.suggestion && (
            <div
              data-testid="writing-suggestion"
              className="bg-primary-soft space-y-2 rounded-md p-2 text-sm"
            >
              <p lang="en" dir="ltr" className="whitespace-pre-wrap">
                {state.suggestion}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button size="xs" onClick={() => session.takeSuggestion(true)}>
                  {t('writing.useSuggestion')}
                </Button>
                <Button size="xs" variant="outline" onClick={() => session.takeSuggestion(false)}>
                  {t('writing.keepMine')}
                </Button>
              </div>
            </div>
          )}
          {state.suggestError && (
            <p className="text-destructive text-sm">{t('translator.error.failedTitle')}</p>
          )}
        </div>
      </div>

      {type === 'academic_task1' && (
        <label className="flex flex-col gap-1 text-sm font-medium">
          {t('writing.figure')}
          <Textarea
            dir="auto"
            data-testid="writing-figure"
            className="max-h-40 font-normal"
            maxLength={WRITING_QUESTION_MAX_CHARS}
            aria-describedby={`${ids}-figure`}
            value={figure}
            onChange={(e) => session.set({ figure: e.target.value })}
          />
          <span id={`${ids}-figure`} className="text-muted-foreground text-xs font-normal">
            {t('writing.figureHint')}
          </span>
        </label>
      )}

      <Textarea
        lang="en"
        dir="ltr"
        spellCheck={false}
        data-testid="writing-draft"
        aria-label={t('writing.draft')}
        aria-invalid={over > 0 || undefined}
        placeholder={t('writing.draftPlaceholder')}
        className="field-sizing-fixed h-80 resize-y"
        maxLength={WRITING_DRAFT_MAX_CHARS}
        value={draft}
        onChange={(e) => session.set({ draft: e.target.value })}
        onBlur={() => void session.flush()}
      />

      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span data-testid="writing-words" className="text-muted-foreground text-sm tabular-nums">
          {t('writing.wordCount', { words })}
          {task && ` · ${t('writing.minimum', { words: task.words })}`}
        </span>
        {task && (
          <ExamTimer
            endsAt={state.timerEndsAt}
            minutes={task.minutes}
            onToggle={session.toggleTimer}
          />
        )}
        <Button
          size="sm"
          className="ms-auto"
          data-testid="writing-check"
          disabled={!canCheck}
          title={`${t('writing.check')} (Ctrl/⌘ + Enter)`}
          onClick={check}
        >
          {t('writing.check')}
        </Button>
      </div>
      {task && words > 0 && words < task.words && (
        <p
          data-testid="writing-short"
          className="text-warning-soft-foreground bg-warning-soft rounded-md p-2 text-sm"
        >
          {t('writing.tooShort', { words: task.words })}
        </p>
      )}
      {over > 0 && (
        <p role="alert" className="text-destructive text-sm">
          {t('writing.tooLong', { over })}
        </p>
      )}
    </div>
  )
}
