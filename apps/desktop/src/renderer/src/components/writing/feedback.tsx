import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  WritingCategory,
  WritingCriterion,
  type WritingAttempt,
  type WritingCorrection,
  type WritingType,
} from '@engclaw/ipc-contract'
import { CopyButton } from '@/components/translate/result-view'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { diffText } from '@/lib/text-diff'
import { cn } from '@/lib/utils'

const bandLabel = (band: number | null, language: string): string =>
  band === null ? '–' : band.toLocaleString(language, { minimumFractionDigits: 1 })

const criterionKey = (criterion: WritingCriterion, type: WritingType): string =>
  criterion !== 'task' ? criterion : type === 'task2' ? 'taskResponse' : 'taskAchievement'

/** The checked text with every located correction marked. */
function Marked({
  text,
  corrections,
  selected,
  onSelect,
}: {
  text: string
  corrections: (WritingCorrection & { index: number })[]
  selected: number | null
  onSelect: (index: number) => void
}) {
  const located = corrections
    .flatMap((c) => (c.span ? [{ ...c, span: c.span }] : []))
    .sort((a, b) => a.span.start - b.span.start)
  const parts: React.ReactNode[] = []
  let at = 0
  for (const c of located) {
    parts.push(text.slice(at, c.span.start))
    parts.push(
      <button
        key={c.index}
        type="button"
        data-testid="writing-mark"
        aria-pressed={selected === c.index}
        aria-label={`${c.quote} → ${c.fix}`}
        onClick={() => onSelect(c.index)}
        className={cn(
          'focus-visible:ring-ring/50 inline rounded-sm text-start underline decoration-2 underline-offset-4 outline-none focus-visible:ring-[3px]',
          selected === c.index
            ? 'bg-warning text-warning-foreground decoration-transparent'
            : 'bg-warning-soft decoration-warning',
        )}
      >
        {text.slice(c.span.start, c.span.end)}
      </button>,
    )
    at = c.span.end
  }
  parts.push(text.slice(at))
  return (
    <p
      lang="en"
      dir="ltr"
      data-testid="writing-checked-text"
      className="bg-card rounded-xl border p-3 leading-8 whitespace-pre-wrap"
    >
      {parts}
    </p>
  )
}

/** The bands of every scored attempt side by side. */
function Compare({ attempts, type }: { attempts: WritingAttempt[]; type: WritingType }) {
  const { t, i18n } = useTranslation()
  const scored = attempts.flatMap((a, i) =>
    a.feedback.criteria ? [{ number: i + 1, id: a.id, feedback: a.feedback }] : [],
  )
  if (scored.length < 2) return null
  const rows = [
    ...WritingCriterion.options.map((c) => ({
      label: t(`writing.criteria.${criterionKey(c, type)}`),
      values: scored.map((a) => a.feedback.criteria![c].band),
    })),
    { label: t('writing.overall'), values: scored.map((a) => a.feedback.overall) },
  ]
  return (
    <section className="space-y-2">
      <h3 className="font-semibold">{t('writing.compare')}</h3>
      <div className="overflow-x-auto">
        <table data-testid="writing-compare" className="w-full text-sm">
          <thead>
            <tr>
              <td />
              {scored.map((a) => (
                <th key={a.id} scope="col" className="px-2 py-1 text-end font-medium">
                  {t('writing.attempt', { number: a.number })}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.label} className="border-t">
                <th scope="row" className="py-1 text-start font-normal">
                  {row.label}
                </th>
                {row.values.map((value, i) => (
                  <td key={scored[i]!.id} className="px-2 py-1 text-end tabular-nums">
                    {bandLabel(value, i18n.language)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

/** The stronger version of the same text, with what changed. */
function Improved({ attempt }: { attempt: WritingAttempt & { rewrite: string } }) {
  const { t } = useTranslation()
  const [changes, setChanges] = useState(true)
  return (
    <div className="bg-card space-y-2 rounded-xl border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          size="xs"
          variant="outline"
          aria-pressed={changes}
          onClick={() => setChanges(!changes)}
        >
          {t('writing.showChanges')}
        </Button>
        <CopyButton text={attempt.rewrite} label={t('writing.improved')} />
      </div>
      <p
        lang="en"
        dir="ltr"
        data-testid="writing-improved"
        className="leading-7 whitespace-pre-wrap"
      >
        {changes
          ? diffText(attempt.text, attempt.rewrite, 'en').map((part, i) =>
              part.kind === 'same' ? (
                part.text
              ) : part.kind === 'removed' ? (
                <del key={i} className="bg-destructive-soft text-muted-foreground">
                  <span className="sr-only">{t('translator.removed')} </span>
                  {part.text}
                </del>
              ) : (
                <ins key={i} className="bg-success-soft text-success-soft-foreground no-underline">
                  <span className="sr-only">{t('translator.added')} </span>
                  {part.text}
                </ins>
              ),
            )
          : attempt.rewrite}
      </p>
    </div>
  )
}

/** Bands, priorities and corrections of one attempt (ENGC-325, 326). */
export function WritingFeedbackView({
  type,
  attempts,
  attempt,
  onShow,
  rewrite,
}: {
  type: WritingType
  attempts: WritingAttempt[]
  attempt: WritingAttempt
  onShow: (id: string) => void
  /** The button, progress or error of the improved version, while there is none. */
  rewrite: React.ReactNode
}) {
  const { t, i18n } = useTranslation()
  const ids = useId()
  const [filter, setFilter] = useState<WritingCategory | null>(null)
  const [selected, setSelected] = useState<number | null>(null)
  const { feedback } = attempt
  const corrections = feedback.corrections.map((c, index) => ({ ...c, index }))
  const shown = corrections.filter((c) => !filter || c.category === filter)
  const categories = WritingCategory.options.filter((o) =>
    corrections.some((c) => c.category === o),
  )

  const select = (index: number) => {
    setSelected(index)
    document.getElementById(`${ids}-${index}`)?.scrollIntoView?.({ block: 'nearest' })
  }

  return (
    <div className="space-y-5" data-testid="writing-feedback">
      {attempts.length > 1 && (
        <div role="group" aria-label={t('writing.attempts')} className="flex flex-wrap gap-2">
          {attempts.map((a, i) => (
            <Button
              key={a.id}
              size="xs"
              variant={a.id === attempt.id ? 'default' : 'outline'}
              aria-pressed={a.id === attempt.id}
              data-testid="writing-attempt"
              title={new Date(a.createdAt).toLocaleString(i18n.language)}
              onClick={() => onShow(a.id)}
            >
              {t('writing.attempt', { number: i + 1 })}
            </Button>
          ))}
        </div>
      )}

      {feedback.criteria && (
        <section className="space-y-3">
          <div className="bg-primary-soft flex flex-wrap items-center gap-4 rounded-xl p-4">
            <span data-testid="writing-overall" className="text-4xl font-semibold tabular-nums">
              {bandLabel(feedback.overall, i18n.language)}
            </span>
            <span className="min-w-0 flex-1 basis-48">
              <span className="block font-semibold">{t('writing.overall')}</span>
              <span className="block text-sm">{t('writing.estimate')}</span>
            </span>
          </div>
          {type === 'academic_task1' && (
            <p className="text-muted-foreground text-xs">{t('writing.figureNote')}</p>
          )}
          <ul className="space-y-2">
            {WritingCriterion.options.map((criterion) => {
              const c = feedback.criteria![criterion]
              return (
                <li
                  key={criterion}
                  data-testid={`writing-criterion-${criterion}`}
                  className="bg-card space-y-2 rounded-xl border p-3 text-sm"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-semibold">
                      {t(`writing.criteria.${criterionKey(criterion, type)}`)}
                    </h3>
                    <Badge variant="secondary" className="tabular-nums">
                      {bandLabel(c.band, i18n.language)}
                    </Badge>
                  </div>
                  {c.strengths && (
                    <p dir="auto">
                      <span className="font-medium">{t('writing.strengths')}: </span>
                      {c.strengths}
                    </p>
                  )}
                  {c.improve && (
                    <p dir="auto">
                      <span className="font-medium">{t('writing.improve')}: </span>
                      {c.improve}
                    </p>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {feedback.priorities.length > 0 && (
        <section className="space-y-2">
          <h3 className="font-semibold">{t('writing.priorities')}</h3>
          <ol data-testid="writing-priorities" className="list-decimal space-y-1 ps-5 text-sm">
            {feedback.priorities.map((p, i) => (
              <li key={i} dir="auto">
                {p}
              </li>
            ))}
          </ol>
        </section>
      )}

      <section className="space-y-2">
        <h3 className="font-semibold">{t('writing.corrections')}</h3>
        {corrections.length === 0 ? (
          <p className="text-muted-foreground text-sm">{t('writing.noCorrections')}</p>
        ) : (
          <>
            <Marked text={attempt.text} corrections={shown} selected={selected} onSelect={select} />
            {categories.length > 1 && (
              <div
                role="group"
                aria-label={t('writing.corrections')}
                className="flex flex-wrap gap-1"
              >
                {[null, ...categories].map((category) => (
                  <Button
                    key={category ?? 'all'}
                    size="xs"
                    variant={filter === category ? 'default' : 'outline'}
                    aria-pressed={filter === category}
                    data-testid={`writing-filter-${category ?? 'all'}`}
                    onClick={() => setFilter(category)}
                  >
                    {t(category ? `writing.categories.${category}` : 'writing.all')}
                  </Button>
                ))}
              </div>
            )}
            <ul className="space-y-2">
              {shown.map((c) => (
                <li key={c.index} id={`${ids}-${c.index}`}>
                  <button
                    type="button"
                    data-testid="writing-correction"
                    aria-pressed={selected === c.index}
                    onClick={() => setSelected(c.index)}
                    className={cn(
                      'bg-card focus-visible:ring-ring/50 w-full space-y-1 rounded-xl border p-3 text-start text-sm outline-none focus-visible:ring-[3px]',
                      selected === c.index && 'border-warning',
                    )}
                  >
                    <Badge variant="outline">{t(`writing.categories.${c.category}`)}</Badge>
                    <span lang="en" dir="ltr" className="block">
                      <del className="text-muted-foreground">{c.quote}</del>{' '}
                      <span aria-hidden>→</span>{' '}
                      <ins className="font-medium no-underline">{c.fix}</ins>
                    </span>
                    {c.reason && (
                      <span dir="auto" className="text-muted-foreground block">
                        {c.reason}
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section className="space-y-2">
        <h3 className="font-semibold">{t('writing.improved')}</h3>
        {attempt.rewrite ? (
          <Improved attempt={{ ...attempt, rewrite: attempt.rewrite }} />
        ) : (
          rewrite
        )}
      </section>

      <Compare attempts={attempts} type={type} />
    </div>
  )
}
