import { useEffect, useId, useRef, useState } from 'react'
import { Check, ChevronDown, Ear, Pencil, Play, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { wordSpans } from '@engclaw/pronounce'
import type { PronunciationFinding } from '@engclaw/ipc-contract'
import { ConverseEditor } from '@/components/converse-editor'
import { ConverseGrammar } from '@/components/converse-grammar'
import { ConverseSoundPanel } from '@/components/converse-sound-panel'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ClickableWord } from '@/components/ui/clickable-word'
import { MessageBubble } from '@/components/ui/conversation'
import type { ConverseMessage } from '@/lib/converse'
import type { Editing } from '@/lib/use-converse'

export interface LearnerActions {
  edit: (id: string, position?: number) => void
  setFindings: (id: string, findings: PronunciationFinding[]) => void
  playMine: () => void
  /** Silences whatever Converse is playing. */
  quiet: () => void
  check: (text: string) => void
  sendPlain: (text: string) => void
  keepEditing: () => void
  cancelEdit: () => void
  retryGrammar: (id: string) => void
}

/** The word of a finding as the learner's message writes it. */
const written = (text: string, finding: PronunciationFinding): string =>
  wordSpans(text)[finding.position]?.word ?? finding.word

/** The message with its marked words as buttons: underline and icon, never colour alone. */
function Marked({
  text,
  findings,
  open,
  onOpen,
  refs,
}: {
  text: string
  findings: PronunciationFinding[]
  open: number | null
  onOpen: (position: number) => void
  refs: Map<number, HTMLButtonElement>
}) {
  const { t } = useTranslation()
  const spans = wordSpans(text)
  const marks = findings
    .map((f) => ({ position: f.position, span: spans[f.position], certainty: f.certainty }))
    .filter((m) => m.span !== undefined)
    .sort((a, b) => a.position - b.position)
  let from = 0
  return (
    <bdi>
      {marks.map(({ position, span, certainty }) => {
        const before = text.slice(from, span!.start)
        from = span!.end
        return (
          <span key={position}>
            {before}
            <ClickableWord
              ref={(node) => {
                if (node) refs.set(position, node)
                else refs.delete(position)
              }}
              className="decoration-primary-foreground hover:decoration-foreground aria-expanded:text-foreground aria-expanded:decoration-foreground inline-flex items-center gap-1 decoration-wavy"
              aria-label={t(certainty ? 'converse.coaching.chipSay' : 'converse.coaching.marked', {
                word: span!.word,
              })}
              aria-expanded={open === position}
              data-testid="converse-marked"
              onClick={() => onOpen(position)}
            >
              {span!.word}
              <Ear aria-hidden="true" className="size-3" />
            </ClickableWord>
          </span>
        )
      })}
      {text.slice(from)}
    </bdi>
  )
}

function Question({
  word,
  onPlayMine,
  onYes,
  onNo,
}: {
  word: string
  onPlayMine?: () => void
  onYes: () => void
  onNo: () => void
}) {
  const { t } = useTranslation()
  const id = useId()
  return (
    <div
      role="group"
      aria-labelledby={id}
      className="bg-card flex max-w-[56ch] flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border px-3 py-2"
      data-testid="converse-question"
    >
      <div className="min-w-0 flex-1 basis-52">
        <p id={id} className="text-sm font-medium">
          {t('converse.coaching.question', { word })}
        </p>
        <p className="text-muted-foreground text-xs">{t('converse.coaching.questionWhy')}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {onPlayMine && (
          <Button variant="ghost" size="sm" onClick={onPlayMine}>
            <Play aria-hidden="true" />
            {t('converse.coaching.playMine')}
          </Button>
        )}
        <Button size="sm" data-testid="converse-yes" onClick={onYes}>
          <Check aria-hidden="true" />
          {t('converse.coaching.yes')}
        </Button>
        <Button size="sm" variant="outline" data-testid="converse-no" onClick={onNo}>
          <X aria-hidden="true" />
          {t('converse.coaching.no')}
        </Button>
      </div>
    </div>
  )
}

/**
 * One thing the learner said: the text, what stood out in it, and the way to correct it. Only the
 * latest message, while its recording is held, can be corrected or played back.
 */
export function ConverseLearnerTurn({
  message,
  latest,
  recorded,
  editing,
  english,
  marking,
  grammar,
  language,
  actions,
}: {
  message: ConverseMessage
  /** Nothing has been said since. */
  latest: boolean
  /** Its recording is still in memory. */
  recorded: boolean
  editing: Editing | null
  english: boolean
  /** Pronunciation feedback is on. */
  marking: boolean
  /** Grammar feedback is on. */
  grammar: boolean
  /** The learning language. */
  language: string
  actions: LearnerActions
}) {
  const { t } = useTranslation()
  const findings = marking ? (message.findings ?? []) : []
  const editable = recorded && message.serverId !== undefined
  // A corrected message shows what to work on straight away.
  const [open, setOpen] = useState<number | null>(() =>
    latest && message.edited ? (findings[0]?.position ?? null) : null,
  )
  const marks = useRef(new Map<number, HTMLButtonElement>())
  const notSaid = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement | null>(null)
  const focusPanel = useRef(false)
  const wasEditing = useRef(false)
  const isEditing = editing?.id === message.id

  useEffect(() => {
    if (wasEditing.current && !isEditing) notSaid.current?.focus()
    wasEditing.current = isEditing
  }, [isEditing])

  useEffect(() => {
    if (!focusPanel.current) return
    focusPanel.current = false
    panel.current?.querySelector('button')?.focus()
  }, [open])

  if (isEditing)
    return (
      <ConverseEditor
        text={message.text}
        editing={editing}
        english={english}
        onCheck={actions.check}
        onSendPlain={actions.sendPlain}
        onKeepEditing={actions.keepEditing}
        onCancel={actions.cancelEdit}
      />
    )

  const shown = findings.find((f) => f.position === open)
  // One question at a time: the one asked for, else the first still open on the latest message.
  const asking = shown
    ? shown.confirmed
      ? undefined
      : shown
    : latest
      ? findings.find((f) => !f.confirmed)
      : undefined
  const waiting = latest ? [] : findings.filter((f) => !f.confirmed && f !== asking)
  const play = recorded ? actions.playMine : undefined

  const yes = (finding: PronunciationFinding): void => {
    focusPanel.current = true
    setOpen(finding.position)
    actions.setFindings(
      message.id,
      findings.map((f) => (f.position === finding.position ? { ...f, confirmed: true } : f)),
    )
  }
  const no = (finding: PronunciationFinding): void => {
    setOpen(null)
    if (editable) return actions.edit(message.id, finding.position)
    // Too late to correct it: the word was not theirs, so there is nothing to work on.
    actions.setFindings(
      message.id,
      findings.filter((f) => f.position !== finding.position),
    )
  }

  return (
    <div className="space-y-1.5" data-testid="converse-said">
      <MessageBubble role="user">
        {/* Usually the learning language: isolated so a right-to-left screen cannot reorder it. */}
        <Marked
          text={message.text}
          findings={findings}
          open={open}
          onOpen={(position) => setOpen((now) => (now === position ? null : position))}
          refs={marks.current}
        />
      </MessageBubble>
      <div className="flex flex-col items-end gap-1.5">
        {message.edited && (
          <Badge variant="outline" data-testid="converse-edited">
            <Pencil aria-hidden="true" className="size-3" />
            {t('converse.coaching.edited')}
          </Badge>
        )}
        {asking && (
          <Question
            word={written(message.text, asking)}
            onPlayMine={play}
            onYes={() => yes(asking)}
            onNo={() => no(asking)}
          />
        )}
        {shown?.confirmed && (
          <ConverseSoundPanel
            key={shown.position}
            finding={shown}
            word={written(message.text, shown)}
            onPlayMine={play}
            onTry={actions.quiet}
            hearRef={(node) => {
              panel.current = node
            }}
            onClose={() => {
              setOpen(null)
              marks.current.get(shown.position)?.focus()
            }}
          />
        )}
        {waiting.map((f) => (
          <Button
            key={f.position}
            variant="outline"
            size="sm"
            className="h-7 rounded-full text-xs"
            data-testid="converse-chip"
            onClick={() => setOpen(f.position)}
          >
            {t(f.certainty ? 'converse.coaching.chipSay' : 'converse.coaching.chip', {
              word: written(message.text, f),
              sound: f.target,
            })}
            <ChevronDown aria-hidden="true" />
          </Button>
        ))}
        {grammar && (
          <ConverseGrammar
            message={message}
            language={language}
            onRetry={() => actions.retryGrammar(message.id)}
          />
        )}
        {editable && (
          <Button
            ref={notSaid}
            variant="ghost"
            size="sm"
            className="text-muted-foreground h-7 text-xs"
            data-testid="converse-not-said"
            onClick={() => actions.edit(message.id)}
          >
            <Pencil aria-hidden="true" />
            {t('converse.coaching.notSaid')}
          </Button>
        )}
      </div>
    </div>
  )
}
