import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  Globe2,
  Lightbulb,
  MessageSquareQuote,
  Puzzle,
  Sparkles,
  Volume2,
} from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type {
  AnalysisItem,
  AnalysisItemKind,
  AnalysisOutput,
  LearningLanguage,
  TextAnalysisSuccess,
} from '@engclaw/ipc-contract'
import { AddCardButton, type CardDraft } from '@/components/flashcards/card-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { playPcm } from '@/lib/audio/playback'
import { useLearningLanguage } from '@/lib/learning-language'
import { dictionaryLanguage, textDirection } from '@/lib/translate-session'
import { useAskAgent } from '@/lib/use-ask-agent'
import { useWordLookup } from '@/lib/word-lookup'
import { cn } from '@/lib/utils'

const CARD_KINDS: Partial<Record<AnalysisItemKind, CardDraft['kind']>> = {
  idiom: 'idiom',
  phrasal_verb: 'phrase',
  phrase: 'phrase',
  collocation: 'phrase',
  vocabulary: 'word',
}

/**
 * A flashcard for an idiom, phrase, collocation or word of the analysis: its words in the text, the
 * explanation as meaning, the item's name as a note when it differs, and its example. Null for
 * grammar and context notes, and for items not tied to words.
 */
export function cardDraftOf(item: AnalysisItem, language: string): CardDraft | null {
  const kind = CARD_KINDS[item.kind]
  const text = item.text.trim()
  if (!kind || !text) return null
  return {
    text,
    kind: kind === 'phrase' && !/\s/u.test(text) ? 'word' : kind,
    language,
    meaning: item.explanation || null,
    note: item.title.trim().toLowerCase() === text.toLowerCase() ? null : item.title,
    examples: item.example ? [{ text: item.example, translation: null, source: 'ai' }] : [],
  }
}

/** The sections in the order they are shown; a section with no items is left out. */
export const SECTIONS = [
  { id: 'grammar', kinds: ['grammar'], icon: Lightbulb, tone: 'warning' },
  { id: 'idioms', kinds: ['idiom', 'phrasal_verb'], icon: Sparkles, tone: 'info' },
  { id: 'phrases', kinds: ['phrase', 'collocation'], icon: Puzzle, tone: 'success' },
  { id: 'vocabulary', kinds: ['vocabulary'], icon: BookOpen, tone: 'info' },
  { id: 'context', kinds: ['context'], icon: Globe2, tone: 'warning' },
] as const satisfies readonly {
  id: string
  kinds: readonly AnalysisItemKind[]
  icon: unknown
  tone: string
}[]

const TONE = {
  info: 'bg-info-soft text-info-soft-foreground',
  success: 'bg-success-soft text-success-soft-foreground',
  warning: 'bg-warning-soft text-warning-soft-foreground',
} as const

/** Items of one sentence, grouped into the sections that have any. */
export function sectionsOf(items: readonly (AnalysisItem & { index: number })[]) {
  return SECTIONS.map((section) => ({
    ...section,
    items: items.filter((i) => (section.kinds as readonly string[]).includes(i.kind)),
  })).filter((s) => s.items.length > 0)
}

/**
 * The pieces of a sentence between span edges, each with the items covering it. Spans may overlap
 * (a grammar structure around a phrasal verb), so a piece can belong to several items.
 */
export function pieces(
  text: string,
  start: number,
  end: number,
  items: readonly (AnalysisItem & { index: number })[],
): { text: string; items: number[] }[] {
  const inside = items.filter(
    (i) => i.span && i.span.start < end && i.span.end > start && i.span.end <= text.length,
  )
  const edges = new Set([start, end])
  for (const i of inside) {
    edges.add(Math.max(start, i.span!.start))
    edges.add(Math.min(end, i.span!.end))
  }
  const sorted = [...edges].sort((a, b) => a - b)
  return sorted.slice(0, -1).map((from, n) => {
    const to = sorted[n + 1]!
    return {
      text: text.slice(from, to),
      items: inside
        .filter((i) => i.span!.start <= from && i.span!.end >= to)
        // The narrowest item first: it is the one a click on these words is about.
        .sort((a, b) => a.span!.end - a.span!.start - (b.span!.end - b.span!.start))
        .map((i) => i.index),
    }
  })
}

function useHear(language: LearningLanguage | null): ((text: string) => void) | null {
  const playing = useRef<{ stop: () => void } | null>(null)
  useEffect(() => () => playing.current?.stop(), [])
  // No speech outside the app (the gallery's tests render without it).
  if (!language || !globalThis.window?.engclaw?.tts) return null
  return (text) => {
    playing.current?.stop()
    void window.engclaw.tts
      .speak({ text: text.slice(0, 1000), language })
      .then((res) => {
        if (res.ok) playing.current = playPcm(res.samples, res.sampleRate)
      })
      .catch(() => undefined)
  }
}

interface Shared {
  active: number | null
  setActive: (index: number | null) => void
  language: string | null
  dictionary: LearningLanguage | null
  hear: ((text: string) => void) | null
  compact: boolean
  itemId: (index: number) => string
}

/** The sentence with its analysed words marked; marked words point at their items. */
function MarkedSentence({
  text,
  start,
  end,
  items,
  shared,
}: {
  text: string
  start: number
  end: number
  items: (AnalysisItem & { index: number })[]
  shared: Shared
}) {
  const { t } = useTranslation()
  const { active, setActive, language, itemId } = shared
  return (
    <p
      dir={textDirection(language, text.slice(start, end))}
      lang={language ?? undefined}
      data-testid="analysis-source"
      className="text-base leading-8 wrap-break-word whitespace-pre-wrap"
    >
      {pieces(text, start, end, items).map((piece, n) => {
        if (piece.items.length === 0) return <span key={n}>{piece.text}</span>
        const first = piece.items[0]!
        const lit = active !== null && piece.items.includes(active)
        return (
          <mark
            key={n}
            tabIndex={0}
            data-testid="analysis-mark"
            data-active={lit || undefined}
            aria-describedby={itemId(first)}
            title={t('translator.analysis.showItem')}
            onMouseEnter={() => setActive(first)}
            onMouseLeave={() => setActive(null)}
            onFocus={() => setActive(first)}
            onBlur={() => setActive(null)}
            onClick={() =>
              document.getElementById(itemId(first))?.scrollIntoView({ block: 'nearest' })
            }
            className={cn(
              'decoration-primary/60 focus-visible:ring-ring cursor-pointer rounded-sm bg-transparent text-inherit underline decoration-2 underline-offset-4 outline-none focus-visible:ring-2',
              lit && 'bg-primary-soft decoration-primary',
            )}
          >
            {piece.text}
          </mark>
        )
      })}
    </p>
  )
}

function AskButton({ item, sentence }: { item: AnalysisItem; sentence: string }) {
  const { t } = useTranslation()
  const ask = useAskAgent(item.text || item.title, sentence)
  return (
    <Button
      variant="outline"
      size="xs"
      data-testid="analysis-ask"
      disabled={!ask.available}
      title={ask.available ? undefined : t('dict.askSetupHint')}
      onClick={() => ask.onAsk('explain')}
    >
      <Sparkles />
      {t('translator.analysis.ask')}
    </Button>
  )
}

function ItemCard({
  item,
  sentence,
  shared,
}: {
  item: AnalysisItem & { index: number }
  sentence: string
  shared: Shared
}) {
  const { t } = useTranslation()
  const lookup = useWordLookup()
  const { active, setActive, language, dictionary, hear, compact, itemId } = shared
  const learning = useLearningLanguage()
  const lit = active === item.index
  const words = item.text || item.title
  // Cards are for what is being learned.
  const draft = dictionary === learning ? cardDraftOf(item, learning) : null
  return (
    <li
      id={itemId(item.index)}
      data-testid="analysis-item"
      data-kind={item.kind}
      data-active={lit || undefined}
      onMouseEnter={() => item.span && setActive(item.index)}
      onMouseLeave={() => item.span && setActive(null)}
      onFocus={() => item.span && setActive(item.index)}
      onBlur={(e) => {
        if (item.span && !e.currentTarget.contains(e.relatedTarget)) setActive(null)
      }}
      tabIndex={item.span ? 0 : undefined}
      className={cn(
        'bg-card focus-visible:ring-ring space-y-1.5 rounded-lg border p-3 outline-none focus-visible:ring-2',
        lit && 'border-primary bg-primary-soft/40',
      )}
    >
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <p className="text-sm font-semibold wrap-break-word" dir="auto">
          {item.title}
        </p>
        {item.text && item.text !== item.title && (
          <span
            lang={language ?? undefined}
            dir="auto"
            className="text-muted-foreground text-sm wrap-break-word"
          >
            “{item.text}”
          </span>
        )}
        {item.kind === 'phrasal_verb' && (
          <Badge variant="outline">{t('translator.analysis.kind.phrasal_verb')}</Badge>
        )}
      </div>
      {item.explanation && (
        <p className="text-sm wrap-break-word" dir="auto">
          {item.explanation}
        </p>
      )}
      {item.literal && (
        <p className="text-muted-foreground text-sm wrap-break-word" dir="auto">
          {t('translator.analysis.literal', { literal: item.literal })}
        </p>
      )}
      {item.example && (
        <p
          lang={language ?? undefined}
          dir="auto"
          className="text-muted-foreground text-sm italic wrap-break-word"
        >
          “{item.example}”
        </p>
      )}
      <div className="flex flex-wrap gap-2 pt-1">
        {item.kind === 'vocabulary' && dictionary && lookup && (
          <Button
            variant="outline"
            size="xs"
            data-testid="analysis-lookup"
            onClick={() => lookup(words, sentence, dictionary)}
          >
            <BookOpen />
            {t('dict.lookupWord', { word: words })}
          </Button>
        )}
        {hear && item.kind !== 'context' && (item.text || item.example) && (
          <Button
            variant="ghost"
            size="xs"
            data-testid="analysis-hear"
            onClick={() => hear(item.text || item.example!)}
          >
            <Volume2 />
            {t('translator.analysis.hear')}
          </Button>
        )}
        {draft && <AddCardButton draft={draft} />}
        {!compact && <AskButton item={item} sentence={sentence} />}
      </div>
    </li>
  )
}

function Sections({
  items,
  sentence,
  shared,
}: {
  items: (AnalysisItem & { index: number })[]
  sentence: string
  shared: Shared
}) {
  const { t } = useTranslation()
  const sections = sectionsOf(items)
  if (sections.length === 0)
    return <p className="text-muted-foreground text-sm">{t('translator.analysis.nothing')}</p>
  return (
    <div className="space-y-3">
      {sections.map(({ id, icon: Icon, tone, items: own }) => {
        const heading = (
          <>
            <span
              aria-hidden
              className={cn(
                'inline-flex size-6 items-center justify-center rounded-md',
                TONE[tone],
              )}
            >
              <Icon className="size-3.5" />
            </span>
            {t(`translator.analysis.section.${id}`)}
            <span className="text-muted-foreground font-normal">{own.length}</span>
          </>
        )
        const list = (
          <ul className="space-y-2">
            {own.map((item) => (
              <ItemCard key={item.index} item={item} sentence={sentence} shared={shared} />
            ))}
          </ul>
        )
        // The quick window is small: sections start closed there.
        return shared.compact ? (
          <details key={id} data-section={id} className="group">
            <summary className="focus-visible:ring-ring flex cursor-pointer list-none items-center gap-2 rounded-md text-sm font-semibold outline-none focus-visible:ring-2 [&::-webkit-details-marker]:hidden">
              {heading}
              <ChevronDown
                aria-hidden
                className="text-muted-foreground ms-auto size-4 transition-transform group-open:rotate-180"
              />
            </summary>
            <div className="mt-2">{list}</div>
          </details>
        ) : (
          <section key={id} aria-label={t(`translator.analysis.section.${id}`)} data-section={id}>
            <h4 className="mb-2 flex items-center gap-2 text-sm font-semibold">{heading}</h4>
            {list}
          </section>
        )
      })}
    </div>
  )
}

function Overview({ analysis, shared }: { analysis: AnalysisOutput; shared: Shared }) {
  const { t } = useTranslation()
  const { meaning, register, tone, usage } = analysis.overview
  return (
    <section
      aria-label={t('translator.analysis.overview')}
      data-testid="analysis-overview"
      className="bg-card space-y-2 rounded-xl border p-3"
    >
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <MessageSquareQuote aria-hidden className="text-muted-foreground size-4" />
        {t('translator.analysis.overview')}
      </h3>
      <p className="text-base wrap-break-word" dir="auto">
        {meaning}
      </p>
      {(register || tone) && (
        <div className="flex flex-wrap gap-2">
          {register && (
            <Badge variant="secondary" className="whitespace-normal">
              {t('translator.analysis.register', { value: register })}
            </Badge>
          )}
          {tone && (
            <Badge variant="secondary" className="whitespace-normal">
              {t('translator.analysis.tone', { value: tone })}
            </Badge>
          )}
        </div>
      )}
      {usage && (
        <p className="text-muted-foreground text-sm wrap-break-word" dir="auto">
          {usage}
        </p>
      )}
      {analysis.summary && (
        <div className="border-t pt-2">
          <p className="text-sm font-medium">{t('translator.analysis.summary')}</p>
          <p className="text-sm wrap-break-word" dir="auto" data-testid="analysis-summary">
            {analysis.summary}
          </p>
        </div>
      )}
      {shared.hear && (
        <Button
          variant="ghost"
          size="xs"
          className="-ms-2"
          data-testid="analysis-hear-all"
          onClick={() => shared.hear!(analysis.sentences.map((s) => s.text).join(' '))}
        >
          <Volume2 />
          {t('translator.analysis.hearAll')}
        </Button>
      )}
    </section>
  )
}

/**
 * The breakdown of a sentence or paragraph (ENGC-267): overview, then each sentence with its words
 * marked and its items in sections. Marked words and their items light each other up. `compact` is
 * the quick window's: sentences start closed and the agent, which needs the main window, is left out.
 */
export function AnalysisView({
  reply,
  text,
  compact = false,
}: {
  reply: TextAnalysisSuccess
  /** The text that was analysed, which the spans point into. */
  text: string
  compact?: boolean
}) {
  const { t } = useTranslation()
  const { analysis, language } = reply
  const [active, setActive] = useState<number | null>(null)
  const dictionary = dictionaryLanguage(language)
  const hear = useHear(dictionary)
  const prefix = useId()
  // The first sentence of a paragraph starts open in the main window.
  const [open, setOpen] = useState<ReadonlySet<number>>(() => new Set(compact ? [] : [0]))
  const shared: Shared = {
    active,
    setActive,
    language,
    dictionary,
    hear,
    compact,
    itemId: (index) => `${prefix}-item-${index}`,
  }
  const indexed = analysis.items.map((item, index) => ({ ...item, index }))
  const paragraph = analysis.sentences.length > 1

  const sentenceBody = (n: number) => {
    const s = analysis.sentences[n]!
    const own = indexed.filter((i) => i.sentence === n)
    return (
      <div className="space-y-3">
        <MarkedSentence text={text} start={s.start} end={s.end} items={own} shared={shared} />
        {s.translation && (
          <p className="text-muted-foreground text-sm wrap-break-word" dir="auto">
            {s.translation}
          </p>
        )}
        {hear && (
          <Button
            variant="ghost"
            size="xs"
            className="-ms-2"
            data-testid="analysis-hear-sentence"
            onClick={() => hear(s.text)}
          >
            <Volume2 />
            {t('translator.analysis.hearSentence')}
          </Button>
        )}
        <Sections items={own} sentence={s.text} shared={shared} />
      </div>
    )
  }

  return (
    <div className="space-y-3" data-testid="analysis-view">
      <Overview analysis={analysis} shared={shared} />
      {paragraph ? (
        <ol aria-label={t('translator.analysis.sentences')} className="space-y-2">
          {analysis.sentences.map((s, n) => (
            <li key={n}>
              <details
                open={open.has(n)}
                onToggle={(e) => {
                  const isOpen = e.currentTarget.open
                  setOpen((was) => {
                    if (was.has(n) === isOpen) return was
                    const next = new Set(was)
                    if (isOpen) next.add(n)
                    else next.delete(n)
                    return next
                  })
                }}
                data-testid="analysis-sentence"
                className="bg-card rounded-xl border"
              >
                <summary className="focus-visible:ring-ring flex cursor-pointer list-none items-start gap-2 rounded-xl p-3 outline-none focus-visible:ring-2 [&::-webkit-details-marker]:hidden">
                  {open.has(n) ? (
                    <ChevronDown
                      aria-hidden
                      className="text-muted-foreground mt-1 size-4 shrink-0"
                    />
                  ) : (
                    <ChevronRight
                      aria-hidden
                      className="text-muted-foreground mt-1 size-4 shrink-0 rtl:-scale-x-100"
                    />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="text-muted-foreground block text-xs">
                      {t('translator.analysis.sentence', { n: n + 1 })}
                    </span>
                    <span
                      lang={language ?? undefined}
                      dir="auto"
                      className="line-clamp-2 text-sm wrap-break-word"
                    >
                      {s.text}
                    </span>
                  </span>
                  <Badge variant="outline" className="shrink-0">
                    {indexed.filter((i) => i.sentence === n).length}
                  </Badge>
                </summary>
                <div className="border-t p-3">{sentenceBody(n)}</div>
              </details>
            </li>
          ))}
        </ol>
      ) : (
        <div className="bg-card rounded-xl border p-3" data-testid="analysis-sentence">
          {sentenceBody(0)}
        </div>
      )}
    </div>
  )
}
