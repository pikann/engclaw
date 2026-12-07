/**
 * Static designs for Translate and quick access (ENGC-223). Presentational only: fixed sample
 * data, no IPC. The sample sentences are content, not interface text, so they are not translated.
 */
import {
  AlertTriangle,
  ArrowLeft,
  ArrowLeftRight,
  BookOpen,
  CheckCircle2,
  Copy,
  ExternalLink,
  History,
  Languages,
  Pin,
  ScanText,
  Trash2,
  X,
} from 'lucide-react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import type { AnalysisItem, TextAnalysisSuccess } from '@engclaw/ipc-contract'
import { HomeLauncher } from '@/components/home/home-launcher'
import { LanguagePickerButton } from '@/components/language-picker'
import { AppShell, layoutOf } from '@/components/screens/shell'
import { AnalysisView } from '@/components/translate/analysis-view'
import { ErrorState as AppErrorState } from '@/components/translate/result-view'
import { Alert } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ClickableWord } from '@/components/ui/clickable-word'
import { Input } from '@/components/ui/input'
import { Logo } from '@/components/ui/logo'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'

const LANGUAGES = ['en', 'vi', 'zh-CN', 'zh-TW', 'ja', 'ko', 'fr', 'de', 'es', 'ar', 'fa']
const NAMES: Record<string, string> = {
  en: 'English',
  vi: 'Tiếng Việt',
  'zh-CN': '简体中文',
  ar: 'العربية',
}

export type TranslateState =
  | 'empty'
  | 'options'
  | 'long'
  | 'rtlText'
  | 'chosen'
  | 'unsure'
  | 'word'
  | 'correction'
  | 'correct'
  | 'spelling'
  | 'loading'
  | 'noProvider'
  | 'unauthorized'
  | 'rate'
  | 'quota'
  | 'timeout'
  | 'failed'
  | 'tooLong'
  | 'fallback'
  | 'history'
  | 'historyEmpty'
  | 'historyOff'
  | 'analysis'
  | 'analysisParagraph'
  | 'analysisLoading'
  | 'analysisFailed'

type ErrorKind = 'unauthorized' | 'rate' | 'quota' | 'timeout' | 'failed'
const ERRORS: readonly string[] = ['unauthorized', 'rate', 'quota', 'timeout', 'failed']

interface Option {
  label: 'natural' | 'formal' | 'casual' | 'plain'
  text: string
  note?: string
}

const VI_OPTIONS: Option[] = [
  {
    label: 'natural',
    text: 'Bạn có thể gửi cho mình báo cáo trước thứ Sáu được không?',
    note: 'Thân thiện, dùng được với đồng nghiệp.',
  },
  {
    label: 'formal',
    text: 'Anh/chị vui lòng gửi báo cáo cho tôi trước thứ Sáu.',
    note: 'Lịch sự, hợp với email công việc.',
  },
  {
    label: 'casual',
    text: 'Gửi mình cái báo cáo trước thứ Sáu nha?',
    note: 'Chỉ dùng với bạn bè.',
  },
]

const LONG_OPTIONS: Option[] = VI_OPTIONS.map((o) => ({
  ...o,
  text: Array(4).fill(o.text).join(' '),
  note: Array(3).fill(o.note).join(' '),
}))

const AR_OPTIONS: Option[] = [
  { label: 'natural', text: 'هل يمكنك أن ترسل لي التقرير قبل يوم الجمعة؟' },
  { label: 'formal', text: 'يرجى إرسال التقرير إليّ قبل يوم الجمعة.' },
]

const ANALYSIS_SENTENCE = 'If I had known about the traffic, I would have called the meeting off.'
const ANALYSIS_PARAGRAPH =
  'Sorry for the short notice, but we need to push the review back to Thursday. The client dropped the ball on the data, so we are running behind. Fingers crossed it will be worth the wait.'

type SampleItem = Omit<AnalysisItem, 'span' | 'text' | 'sentence'> & { quote?: string }

/** A real analysis reply for the real view; spans are found in the text like the service does. */
function sampleAnalysis(
  text: string,
  sentences: { translation: string }[],
  items: (SampleItem & { sentence?: number })[],
  overview: TextAnalysisSuccess['analysis']['overview'],
  summary = '',
): TextAnalysisSuccess {
  let from = 0
  const parts = sentences.map(({ translation }, n) => {
    const rest = text.slice(from)
    const end = n === sentences.length - 1 ? text.length : from + rest.search(/[.!?] /) + 1
    const s = { text: text.slice(from, end), start: from, end, translation }
    from = end + 1
    return s
  })
  return {
    ok: true,
    language: 'en',
    analysis: {
      overview,
      sentences: parts,
      summary,
      items: items.map(({ quote = '', sentence = 0, ...item }) => {
        const at = quote ? text.indexOf(quote) : -1
        return {
          ...item,
          text: at >= 0 ? quote : '',
          span: at >= 0 ? { start: at, end: at + quote.length } : null,
          sentence,
        }
      }),
    },
  }
}

const SENTENCE_ANALYSIS = sampleAnalysis(
  ANALYSIS_SENTENCE,
  [{ translation: 'Nếu tôi biết trước chuyện kẹt xe, tôi đã hủy cuộc họp rồi.' }],
  [
    {
      kind: 'grammar',
      quote: 'If I had known about the traffic, I would have called',
      title: 'Third conditional',
      explanation:
        'If + past perfect, then would have + past participle: an imagined past that did not happen.',
      example: 'If she had asked, I would have helped.',
    },
    {
      kind: 'phrasal_verb',
      quote: 'called the meeting off',
      title: 'call something off',
      explanation: 'To cancel something that was planned.',
      literal: 'call + off',
      example: 'They called off the match because of the rain.',
    },
    {
      kind: 'collocation',
      quote: 'the traffic',
      title: 'know about the traffic',
      explanation: '“Traffic” here means heavy traffic: the roads were busy.',
    },
    {
      kind: 'context',
      title: 'Regret, said lightly',
      explanation:
        'A common way to explain being late or a missed plan without blaming anyone directly.',
    },
  ],
  {
    meaning: 'I did not know about the traffic; had I known, I would have cancelled the meeting.',
    register: 'neutral',
    tone: 'regretful',
    usage: 'Explaining to colleagues or friends why a plan went wrong.',
  },
)

const PARAGRAPH_ANALYSIS = sampleAnalysis(
  ANALYSIS_PARAGRAPH,
  [
    { translation: 'Xin lỗi vì báo gấp, nhưng chúng ta cần lùi buổi đánh giá sang thứ Năm.' },
    { translation: 'Khách hàng làm hỏng phần dữ liệu, nên chúng ta đang bị chậm.' },
    { translation: 'Hy vọng là đáng để chờ.' },
  ],
  [
    {
      kind: 'phrase',
      quote: 'Sorry for the short notice',
      title: 'Sorry for the short notice',
      explanation: 'A polite opener when telling people about a change very late.',
    },
    {
      kind: 'phrasal_verb',
      quote: 'push the review back',
      title: 'push something back',
      explanation: 'To move something to a later time.',
    },
    {
      kind: 'idiom',
      quote: 'dropped the ball',
      sentence: 1,
      title: 'drop the ball',
      explanation: 'To make a mistake by not doing something you were responsible for.',
      literal: 'to let a ball fall',
    },
    {
      kind: 'grammar',
      quote: 'we are running behind',
      sentence: 1,
      title: 'Present continuous for a current situation',
      explanation: 'Describes a temporary situation happening now.',
    },
    {
      kind: 'idiom',
      quote: 'Fingers crossed',
      sentence: 2,
      title: 'Fingers crossed',
      explanation: 'Said when hoping that something will happen as you want.',
      literal: 'crossing your fingers for luck',
    },
    {
      kind: 'vocabulary',
      quote: 'notice',
      title: 'notice',
      explanation: 'Information or a warning that something will happen.',
    },
  ],
  {
    meaning: 'A message moving a review to Thursday because the client was late with the data.',
    register: 'semi-formal',
    tone: 'apologetic, hopeful',
    usage: 'A work chat or email to a team.',
  },
  'The review moves to Thursday because the client was late with the data; the writer hopes it will be worth it.',
)

const ANALYSIS_STATES: readonly TranslateState[] = [
  'analysis',
  'analysisParagraph',
  'analysisLoading',
  'analysisFailed',
]

/** English words become buttons, as they will in the real view. */
function Words({ text, lang }: { text: string; lang: string }) {
  if (lang !== 'en')
    return (
      <bdi lang={lang} dir="auto">
        {text}
      </bdi>
    )
  return (
    <bdi dir="ltr" lang="en">
      {text
        .split(/(\p{L}[\p{L}’']*)/u)
        .map((part, i) => (i % 2 ? <ClickableWord key={i}>{part}</ClickableWord> : part))}
    </bdi>
  )
}

function CopyButton({ label }: { label: string }) {
  const { t } = useTranslation()
  return (
    <Button variant="ghost" size="icon-sm" aria-label={t('screens.translate.copyOf', { label })}>
      <Copy />
    </Button>
  )
}

function Options({ options, lang }: { options: Option[]; lang: string }) {
  const { t } = useTranslation()
  return (
    <ol aria-label={t('screens.translate.options')} className="space-y-3">
      {options.map((o, i) => {
        const label = t(`screens.translate.label.${o.label}`)
        return (
          <li key={i} className="bg-card space-y-2 rounded-xl border p-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary">{label}</Badge>
              {i === 0 && options.length > 1 && (
                <Badge variant="outline">{t('screens.translate.recommended')}</Badge>
              )}
              <span className="ms-auto">
                <CopyButton label={label} />
              </span>
            </div>
            <p dir="auto" className="text-base wrap-break-word">
              <Words text={o.text} lang={lang} />
            </p>
            {o.note && <p className="text-muted-foreground text-sm wrap-break-word">{o.note}</p>}
          </li>
        )
      })}
    </ol>
  )
}

function Meanings() {
  const { t } = useTranslation()
  const meanings = [
    ['ngân hàng', 'noun', 'I opened an account at the bank.'],
    ['bờ (sông)', 'noun', 'We sat on the bank of the river.'],
    ['gửi tiền', 'verb', 'She banks with a local branch.'],
  ] as const
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold">{t('screens.translate.meanings')}</h3>
      <ol className="bg-card divide-y rounded-xl border">
        {meanings.map(([meaning, pos, example]) => (
          <li key={meaning} className="flex items-start gap-3 p-3">
            <div className="min-w-0 flex-1 space-y-1">
              <p className="flex flex-wrap items-baseline gap-2">
                <span lang="vi" className="font-medium">
                  {meaning}
                </span>
                <span className="text-muted-foreground text-xs italic">{pos}</span>
              </p>
              <p className="text-muted-foreground text-sm">
                <Words text={example} lang="en" />
              </p>
            </div>
            <CopyButton label={meaning} />
          </li>
        ))}
      </ol>
    </section>
  )
}

/** Deleted text is struck through and added text underlined, each also named for screen readers. */
function Change({ kind, children }: { kind: 'removed' | 'added'; children: string }) {
  const { t } = useTranslation()
  const Tag = kind === 'removed' ? 'del' : 'ins'
  return (
    <Tag
      className={cn(
        'rounded-sm px-0.5',
        kind === 'removed'
          ? 'bg-destructive-soft text-foreground line-through'
          : 'bg-success-soft text-success-soft-foreground underline decoration-2 underline-offset-4',
      )}
    >
      <span className="sr-only">[{t(`screens.translate.${kind}`)}: </span>
      {children}
      <span className="sr-only">]</span>
    </Tag>
  )
}

function Correction() {
  const { t } = useTranslation()
  const reasons = [
    ['go → went', '“Yesterday” puts the action in the past.'],
    ['a', 'A singular countable noun needs an article.'],
  ] as const
  return (
    <div className="space-y-4">
      <section className="bg-card space-y-2 rounded-xl border p-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">{t('screens.translate.corrected')}</h3>
          <CopyButton label={t('screens.translate.corrected')} />
        </div>
        <p lang="en" dir="ltr" className="text-base leading-8">
          Yesterday I <Change kind="removed">go</Change> <Change kind="added">went</Change> to{' '}
          <Change kind="added">a</Change> meeting with my team.
        </p>
      </section>
      <section className="space-y-2">
        <h3 className="text-sm font-semibold">{t('screens.translate.changes')}</h3>
        <ol className="bg-card list-inside list-decimal divide-y rounded-xl border">
          {reasons.map(([what, why]) => (
            <li key={what} className="p-3 text-sm">
              <bdi className="font-medium">{what}</bdi>
              <span className="text-muted-foreground block">{why}</span>
            </li>
          ))}
        </ol>
      </section>
      <section className="space-y-2">
        <h3 className="text-sm font-semibold">{t('screens.translate.rewrites')}</h3>
        <Options
          lang="en"
          options={[
            { label: 'natural', text: 'I had a meeting with my team yesterday.' },
            { label: 'formal', text: 'Yesterday I attended a meeting with my team.' },
          ]}
        />
      </section>
    </div>
  )
}

function AlreadyCorrect() {
  const { t } = useTranslation()
  return (
    <div className="space-y-4">
      <div
        role="status"
        className="border-success bg-success-soft text-success-soft-foreground flex gap-3 rounded-xl border p-3 text-sm"
      >
        <CheckCircle2 aria-hidden className="size-5 shrink-0" />
        <p>
          <span className="block font-semibold">{t('screens.translate.correct')}</span>
          {t('screens.translate.correctBody')}
        </p>
      </div>
      <section className="space-y-2">
        <h3 className="text-sm font-semibold">{t('screens.translate.rewrites')}</h3>
        <Options
          lang="en"
          options={[{ label: 'casual', text: 'I met up with my team yesterday.' }]}
        />
      </section>
    </div>
  )
}

function Spelling() {
  const { t } = useTranslation()
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold">{t('screens.translate.suggestions')}</h3>
      <ul className="bg-card divide-y rounded-xl border">
        {['necessary', 'necessarily', 'necessity'].map((w) => (
          <li key={w} className="flex items-center gap-2 p-2 ps-3">
            <span className="min-w-0 flex-1">
              <Words text={w} lang="en" />
            </span>
            <CopyButton label={w} />
          </li>
        ))}
      </ul>
    </section>
  )
}

function Message({
  title,
  body,
  action,
}: {
  title: string
  body: string
  action?: React.ReactNode
}) {
  return (
    <div className="flex h-full min-h-48 flex-col items-center justify-center gap-3 rounded-xl border border-dashed p-6 text-center">
      <Languages aria-hidden className="text-muted-foreground size-8" />
      <p className="font-semibold">{title}</p>
      <p className="text-muted-foreground max-w-sm text-sm">{body}</p>
      {action}
    </div>
  )
}

function ErrorState({ kind }: { kind: ErrorKind }) {
  const { t } = useTranslation()
  return (
    <Alert className="border-destructive bg-destructive-soft space-y-2">
      <p className="flex items-center gap-2 font-semibold">
        <AlertTriangle aria-hidden className="size-4 shrink-0" />
        {t(`screens.translate.error.${kind}Title`)}
      </p>
      <p>{t(`screens.translate.error.${kind}Body`)}</p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm">{t('screens.translate.error.retry')}</Button>
        {(kind === 'unauthorized' || kind === 'quota') && (
          <Button size="sm" variant="outline">
            {t('screens.translate.setup')}
          </Button>
        )}
      </div>
    </Alert>
  )
}

/** The result area: one view, shared by the main screen and the quick window. */
export function ResultView({ state }: { state: TranslateState }) {
  const { t } = useTranslation()
  if (ERRORS.includes(state)) return <ErrorState kind={state as ErrorKind} />
  switch (state) {
    case 'analysis':
      return <AnalysisView reply={SENTENCE_ANALYSIS} text={ANALYSIS_SENTENCE} />
    case 'analysisParagraph':
      return <AnalysisView reply={PARAGRAPH_ANALYSIS} text={ANALYSIS_PARAGRAPH} />
    case 'analysisFailed':
      return <AppErrorState code="BAD_OUTPUT" onRetry={() => {}} onSettings={() => {}} />
    case 'empty':
    case 'tooLong':
      return (
        <Message
          title={t('screens.translate.emptyTitle')}
          body={t('screens.translate.emptyBody')}
        />
      )
    case 'noProvider':
      return (
        <Message
          title={t('screens.translate.noProviderTitle')}
          body={t('screens.translate.noProviderBody')}
          action={<Button size="sm">{t('screens.translate.setup')}</Button>}
        />
      )
    case 'loading':
    case 'analysisLoading':
      return (
        <div role="status" className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-muted-foreground text-sm">{t('screens.translate.loading')}</span>
            <Button size="sm" variant="outline">
              {t('screens.translate.cancel')}
            </Button>
          </div>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-24 w-full rounded-xl" />
          ))}
        </div>
      )
    case 'word':
      return <Meanings />
    case 'correction':
      return <Correction />
    case 'correct':
      return <AlreadyCorrect />
    case 'spelling':
      return <Spelling />
    case 'long':
      return <Options options={LONG_OPTIONS} lang="vi" />
    case 'rtlText':
      return <Options options={AR_OPTIONS} lang="ar" />
    case 'fallback':
      return (
        <div className="space-y-3">
          <p role="status" className="text-muted-foreground text-sm">
            {t('screens.translate.fallback')}
          </p>
          <Options options={[{ label: 'plain', text: VI_OPTIONS[0]!.text }]} lang="vi" />
        </div>
      )
    default:
      return <Options options={VI_OPTIONS} lang="vi" />
  }
}

const CORRECTING: readonly TranslateState[] = ['correction', 'correct', 'spelling']
/** States with a result on screen: the source is then shown with clickable words. */
const RAN: readonly TranslateState[] = [
  'options',
  'long',
  'rtlText',
  'chosen',
  'unsure',
  'word',
  'correction',
  'correct',
  'spelling',
  'fallback',
  'history',
  'historyEmpty',
  'historyOff',
  'analysis',
  'analysisParagraph',
]

function sourceFor(state: TranslateState): string {
  const sentence = 'Could you send me the report before Friday?'
  switch (state) {
    case 'empty':
    case 'noProvider':
      return ''
    case 'word':
      return 'bank'
    case 'spelling':
      return 'neccesary'
    case 'correction':
      return 'Yesterday I go to meeting with my team.'
    case 'correct':
      return 'Yesterday I met with my team.'
    case 'unsure':
      return 'OK, taxi!'
    case 'analysis':
    case 'analysisLoading':
    case 'analysisFailed':
      return ANALYSIS_SENTENCE
    case 'analysisParagraph':
      return ANALYSIS_PARAGRAPH
    case 'long':
      return Array(6).fill(sentence).join(' ')
    case 'tooLong':
      return Array(40).fill(sentence).join(' ')
    default:
      return sentence
  }
}

function LanguageBar({ state }: { state: TranslateState }) {
  const { t } = useTranslation()
  const correcting = CORRECTING.includes(state)
  const target = correcting ? 'en' : state === 'rtlText' ? 'ar' : 'vi'
  const detected = state !== 'chosen' && state !== 'unsure' && RAN.includes(state)
  const fromLabel =
    state === 'chosen'
      ? NAMES.en!
      : detected
        ? t('screens.translate.detected', { language: NAMES.en })
        : t('screens.translate.detect')
  return (
    <div className="flex flex-wrap items-center gap-2">
      <LanguagePickerButton
        title={t('screens.translate.from')}
        value={state === 'chosen' ? 'en' : 'auto'}
        label={fromLabel}
        locales={LANGUAGES}
        extras={[{ value: 'auto', label: t('screens.translate.detect') }]}
        onSelect={() => {}}
      />
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={t('screens.translate.swap')}
        disabled={state !== 'chosen' && !detected}
      >
        <ArrowLeftRight className="rtl:-scale-x-100" />
      </Button>
      <LanguagePickerButton
        title={t('screens.translate.to')}
        value={target}
        label={NAMES[target]!}
        locales={LANGUAGES}
        onSelect={() => {}}
      />
    </div>
  )
}

function SourcePane({ state, compact }: { state: TranslateState; compact?: boolean }) {
  const { t } = useTranslation()
  const id = useId()
  const text = sourceFor(state)
  const over = text.length > 1200 && state === 'tooLong'
  const count = over ? 5214 : text.length
  const ran = RAN.includes(state)
  const analysing = ANALYSIS_STATES.includes(state)
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Textarea
        id={id}
        aria-label={t('screens.translate.input')}
        aria-invalid={over || undefined}
        aria-describedby={over ? `${id}-over` : undefined}
        placeholder={t('screens.translate.placeholder')}
        defaultValue={text}
        readOnly={state === 'loading' || state === 'analysisLoading'}
        className={cn('field-sizing-fixed resize-none', compact ? 'h-24' : 'h-40')}
      />
      {ran && <p className="text-muted-foreground text-xs">{t('screens.translate.wordsHint')}</p>}
      <label className="flex flex-col gap-1 text-sm font-medium">
        {t('screens.translate.context')}
        <Input
          placeholder={t('screens.translate.contextPlaceholder')}
          defaultValue={ran ? 'An email to my boss' : ''}
          maxLength={500}
        />
      </label>
      {state === 'unsure' && (
        <div
          role="status"
          className="border-warning bg-warning-soft text-warning-soft-foreground flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm"
        >
          <AlertTriangle aria-hidden className="size-4 shrink-0" />
          <span className="min-w-0 flex-1">{t('screens.translate.unsure')}</span>
          <Button size="xs" variant="outline">
            {t('screens.translate.chooseLanguage')}
          </Button>
        </div>
      )}
      {ran && state !== 'chosen' && state !== 'unsure' && (
        <Button variant="link" size="xs" className="self-start px-0">
          {t('screens.translate.changeDetected')}
        </Button>
      )}
      {over && (
        <p id={`${id}-over`} role="alert" className="text-destructive text-sm">
          {t('screens.translate.tooLong', { over: 214 })}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={cn(
            'text-xs tabular-nums',
            over ? 'text-destructive font-semibold' : 'text-muted-foreground',
          )}
        >
          {t('screens.translate.count', { count })}
        </span>
        <span className="ms-auto flex items-center gap-2">
          <Button
            size="sm"
            variant={analysing ? 'default' : 'outline'}
            disabled={!text || over || state === 'analysisLoading' || state === 'noProvider'}
            title={t('translator.analysis.shortcutHint')}
          >
            {t('translator.analysis.run')}
          </Button>
          <Button
            size="sm"
            variant={analysing ? 'outline' : 'default'}
            disabled={!text || over || state === 'loading' || state === 'noProvider'}
            title={t('screens.translate.shortcutHint')}
          >
            {t(
              CORRECTING.includes(state) ? 'screens.translate.runCorrect' : 'screens.translate.run',
            )}
          </Button>
        </span>
      </div>
      {CORRECTING.includes(state) && (
        <p role="status" className="bg-primary-soft rounded-md p-2 text-sm">
          {t('screens.translate.correcting')}
        </p>
      )}
    </div>
  )
}

function HistoryPanel({ state }: { state: TranslateState }) {
  const { t } = useTranslation()
  const id = useId()
  const rows = [
    ['Could you send me the report before Friday?', 'English → Tiếng Việt'],
    ['Yesterday I go to meeting with my team.', t('screens.translate.kindCorrection')],
    ['bank', 'English → Tiếng Việt'],
  ] as const
  const empty = state === 'historyEmpty'
  return (
    <aside
      aria-label={t('screens.translate.historyTitle')}
      className="bg-card flex w-72 shrink-0 flex-col border-s"
    >
      <div className="flex items-center gap-2 p-3">
        <h3 className="min-w-0 flex-1 text-sm font-semibold">
          {t('screens.translate.historyTitle')}
        </h3>
        <Button variant="ghost" size="icon-sm" aria-label={t('screens.translate.closePanel')}>
          <X />
        </Button>
      </div>
      <div className="flex items-center justify-between gap-2 border-y px-3 py-2 text-sm">
        <label htmlFor={id}>{t('screens.translate.saveHistory')}</label>
        <Switch id={id} defaultChecked={state !== 'historyOff'} />
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        {state === 'historyOff' && (
          <p role="status" className="text-muted-foreground p-3 text-sm">
            {t('screens.translate.historyOff')}
          </p>
        )}
        {empty ? (
          <p className="text-muted-foreground p-3 text-sm">{t('screens.translate.historyEmpty')}</p>
        ) : (
          <ul className="divide-y">
            {rows.map(([text, meta]) => (
              <li key={text} className="flex items-start gap-1 p-2">
                <button
                  type="button"
                  className="hover:bg-primary-soft min-w-0 flex-1 rounded-md p-1 text-start text-sm"
                >
                  <span className="block truncate">{text}</span>
                  <span className="text-muted-foreground block text-xs">{meta}</span>
                </button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t('screens.translate.deleteOf', { text })}
                >
                  <Trash2 />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="border-t p-2">
        <Button variant="outline" size="sm" className="w-full" disabled={empty}>
          {t('screens.translate.clearAll')}
        </Button>
      </div>
    </aside>
  )
}

export function TranslateScreen({
  width,
  state,
  dir,
}: {
  width: number
  state: TranslateState
  dir: 'ltr' | 'rtl'
}) {
  const { t } = useTranslation()
  const historyOpen = state.startsWith('history')
  return (
    <AppShell
      layout={layoutOf(width)}
      active="translate"
      title={t('screens.shell.translate')}
      provider={state === 'noProvider' ? null : 'gpt-5-mini'}
      actions={
        <Button size="sm" variant="outline" aria-expanded={historyOpen}>
          <History />
          {t('screens.translate.history')}
        </Button>
      }
    >
      <div dir={dir} className="flex h-full">
        <div className="min-w-0 flex-1 overflow-auto p-4" tabIndex={0}>
          <div className="mx-auto max-w-6xl space-y-3">
            <LanguageBar state={state} />
            <div
              className={cn(
                'grid grid-cols-1 items-start gap-4',
                !(historyOpen && width < 1100) && 'grid-cols-2',
              )}
            >
              <SourcePane state={state} />
              <div className="min-w-0">
                <ResultView state={state} />
              </div>
            </div>
          </div>
        </div>
        {historyOpen && <HistoryPanel state={state} />}
      </div>
    </AppShell>
  )
}

/** Home with the proposed Translate card: seven cards for English learners (follows D59). */
export function TranslateHome({
  width,
  state,
  dir,
}: {
  width: number
  state: 'ready' | 'noProvider' | 'mandarin'
  dir: 'ltr' | 'rtl'
}) {
  const { t } = useTranslation()
  const mandarin = state === 'mandarin'
  return (
    <AppShell
      layout={layoutOf(width)}
      active="home"
      hidden={mandarin ? ['sounds', 'game'] : []}
      title={t('screens.shell.home')}
      provider={state === 'noProvider' ? null : 'gpt-5-mini'}
    >
      <div dir={dir} className="h-full overflow-auto p-6" data-testid="launcher-scroll">
        <HomeLauncher
          data={{
            learning: mandarin ? 'zh' : 'en',
            notice: null,
            offline: false,
            noProvider: state === 'noProvider',
          }}
        />
      </div>
    </AppShell>
  )
}

export type QuickState =
  | 'empty'
  | 'options'
  | 'correction'
  | 'dictionary'
  | 'noProvider'
  | 'failed'
  | 'analysis'
  | 'analysisParagraph'

/** The compact window (420 × 560): same languages and result view as the main screen. */
export function QuickWindow({ state, dir }: { state: QuickState; dir: 'ltr' | 'rtl' }) {
  const { t } = useTranslation()
  const result: TranslateState = state === 'dictionary' ? 'options' : state
  const analysing = state === 'analysis' || state === 'analysisParagraph'
  return (
    <div dir={dir} className="bg-background flex h-full flex-col overflow-hidden">
      <div className="flex h-10 shrink-0 items-center gap-1 border-b ps-3 pe-1">
        <Logo className="text-primary h-4" />
        <h3 className="min-w-0 flex-1 truncate ps-1 text-sm font-semibold">
          {t('screens.translate.quick.title')}
        </h3>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-pressed={analysing}
          aria-label={t('translator.quick.analyze')}
          className="aria-pressed:bg-primary-soft"
        >
          <ScanText />
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label={t('screens.translate.history')}>
          <History />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-pressed={state === 'correction'}
          aria-label={t('screens.translate.quick.pin')}
          className="aria-pressed:bg-primary-soft"
        >
          <Pin />
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label={t('screens.translate.quick.openApp')}>
          <ExternalLink />
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label={t('screens.translate.quick.close')}>
          <X />
        </Button>
      </div>
      {state === 'dictionary' ? (
        // The dictionary replaces the content inside the small window; a dialog would not fit.
        <div className="min-h-0 flex-1 space-y-3 overflow-auto p-3" tabIndex={0}>
          <Button variant="ghost" size="sm" className="-ms-2">
            <ArrowLeft className="rtl:-scale-x-100" />
            {t('screens.translate.quick.back')}
          </Button>
          <div lang="en" dir="ltr" className="space-y-2">
            <p className="text-2xl font-semibold">report</p>
            <p className="text-muted-foreground text-sm">/rɪˈpɔːrt/ · noun, verb</p>
            <ol className="list-inside list-decimal space-y-1 text-sm">
              <li>A written or spoken account of something.</li>
              <li>To tell people about something that happened.</li>
            </ol>
          </div>
          <Button variant="outline" size="sm">
            <BookOpen />
            {t('screens.translate.quick.openDictionary')}
          </Button>
        </div>
      ) : (
        <div className="min-h-0 flex-1 space-y-3 overflow-auto p-3" tabIndex={0}>
          <LanguageBar state={result} />
          <SourcePane state={result} compact />
          {analysing ? (
            <AnalysisView
              compact
              reply={state === 'analysis' ? SENTENCE_ANALYSIS : PARAGRAPH_ANALYSIS}
              text={state === 'analysis' ? ANALYSIS_SENTENCE : ANALYSIS_PARAGRAPH}
            />
          ) : (
            state !== 'empty' && <ResultView state={result} />
          )}
        </div>
      )}
      <p className="text-muted-foreground shrink-0 border-t px-3 py-1 text-xs">
        {t('screens.translate.quick.hint')}
      </p>
    </div>
  )
}

export type FloatState = 'rest' | 'hover' | 'drag' | 'menu'

function MenuList({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <ul
      aria-label={label}
      className="bg-popover text-popover-foreground w-60 rounded-md border p-1 text-sm shadow-md"
    >
      {children}
    </ul>
  )
}

function MenuRow({ label, trailing }: { label: string; trailing?: React.ReactNode }) {
  return (
    <li className="flex items-center gap-3 rounded-sm px-2 py-1.5">
      <span className="min-w-0 flex-1">{label}</span>
      {trailing && <span className="text-muted-foreground text-xs">{trailing}</span>}
    </li>
  )
}

/** The floating button on a stand-in desktop: its right edge is the edge of the screen. */
export function FloatingButton({ state }: { state: FloatState }) {
  const { t } = useTranslation()
  return (
    // Physical sides on purpose: the screen edge does not move in a right-to-left interface.
    <div dir="ltr" className="bg-muted relative h-44 w-96 overflow-hidden rounded-lg border">
      <button
        type="button"
        aria-label={t('screens.translate.float.button')}
        className={cn(
          'absolute flex items-center justify-center bg-[#007A7B] text-white shadow-md',
          state === 'rest' && 'top-[4.5rem] right-0 h-8 w-1.5 rounded-l-full opacity-35',
          (state === 'hover' || state === 'menu') && 'top-16 right-0 size-11 rounded-l-xl',
          state === 'drag' && 'ring-ring top-16 right-32 size-11 cursor-grabbing rounded-xl ring-2',
        )}
      >
        {state !== 'rest' && <Logo className="h-5" />}
      </button>
      {state === 'hover' && (
        <span className="bg-popover absolute top-[4.6rem] right-16 rounded-md border px-2 py-1 text-xs shadow-sm">
          {t('screens.translate.float.button')}
        </span>
      )}
      {state === 'menu' && (
        <div className="absolute top-8 right-16">
          <MenuList label={t('screens.translate.float.button')}>
            <MenuRow label={t('screens.translate.float.open')} />
            <MenuRow label={t('screens.translate.float.hide')} />
            <MenuRow label={t('screens.translate.float.settings')} />
          </MenuList>
        </div>
      )}
    </div>
  )
}

export type TrayPlatform = 'macos' | 'windows' | 'linux'

/**
 * Tray icon and menu. The real menu is native, so only the order, wording and icon are designed:
 * macOS uses a one-colour template image the system tints; Windows and Linux use the teal tile.
 */
export function TrayMenu({ platform }: { platform: TrayPlatform }) {
  const { t } = useTranslation()
  const mac = platform === 'macos'
  return (
    <div
      className={cn(
        'flex w-60 flex-col items-end gap-1',
        platform === 'windows' && 'flex-col-reverse',
      )}
    >
      <div className="bg-card flex h-8 w-full items-center justify-end gap-3 rounded-md border px-3">
        {mac ? (
          <Logo className="text-foreground h-4" label="Engclaw" />
        ) : (
          <span className="bg-primary text-primary-foreground flex size-5 items-center justify-center rounded-[5px]">
            <Logo className="h-3" label="Engclaw" />
          </span>
        )}
        <span className="text-muted-foreground text-xs tabular-nums">09:41</span>
      </div>
      <MenuList label={t('screens.translate.tray.menu')}>
        <MenuRow
          label={t('screens.translate.tray.quick')}
          trailing={<bdi dir="ltr">{mac ? '⌥⇧T' : 'Alt+Shift+T'}</bdi>}
        />
        <MenuRow label={t('screens.translate.tray.open')} />
        <li aria-hidden="true" className="bg-border my-1 h-px" />
        <MenuRow label={t('screens.translate.tray.floating')} trailing="✓" />
        <MenuRow label={t('screens.translate.tray.settings')} />
        <li aria-hidden="true" className="bg-border my-1 h-px" />
        <MenuRow label={t('screens.translate.tray.quit')} />
      </MenuList>
    </div>
  )
}

export type AccessState =
  'off' | 'on' | 'recording' | 'taken' | 'invalid' | 'noShortcut' | 'noFloating' | 'noTray'

function SettingRow({
  label,
  hint,
  checked,
  disabled,
}: {
  label: string
  hint: string
  checked: boolean
  disabled?: boolean
}) {
  const id = useId()
  return (
    <div className="flex items-start gap-4 p-4">
      <div className="min-w-0 flex-1">
        <label htmlFor={id} className="text-sm font-medium">
          {label}
        </label>
        <p id={`${id}-hint`} className="text-muted-foreground text-sm">
          {hint}
        </p>
      </div>
      <Switch id={id} aria-describedby={`${id}-hint`} checked={checked} disabled={disabled} />
    </div>
  )
}

/** The card in Settings. Everything under the main switch is disabled while it is off. */
export function QuickAccessSettings({ state }: { state: AccessState }) {
  const { t } = useTranslation()
  const on = state !== 'off' && state !== 'noTray'
  const problem =
    state === 'taken'
      ? t('screens.translate.access.taken', { shortcut: 'Alt+Shift+T' })
      : state === 'invalid'
        ? t('screens.translate.access.invalid')
        : null
  const k = (key: string) => t(`screens.translate.access.${key}`)
  return (
    <section className="space-y-2">
      <h3 className="text-lg font-semibold">{k('title')}</h3>
      <div className="bg-card divide-y rounded-xl border">
        <SettingRow
          label={k('switch')}
          hint={k(state === 'noTray' ? 'noTray' : 'switchHint')}
          checked={on}
          disabled={state === 'noTray'}
        />
        <div className="space-y-2 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="min-w-0 flex-1 text-sm font-medium">{k('shortcut')}</span>
            <kbd
              dir="ltr"
              className={cn(
                'rounded-md border px-2 py-1 text-xs',
                state === 'recording' && 'border-ring ring-ring/50 ring-[3px]',
                problem && 'border-destructive',
              )}
            >
              {state === 'recording' ? '…' : state === 'noShortcut' ? k('disabled') : 'Alt+Shift+T'}
            </kbd>
            <Button size="sm" variant="outline" disabled={!on}>
              {k('change')}
            </Button>
            <Button size="sm" variant="ghost" disabled={!on}>
              {k('reset')}
            </Button>
            <Button size="sm" variant="ghost" disabled={!on || state === 'noShortcut'}>
              {k('off')}
            </Button>
          </div>
          {state === 'recording' && (
            <p role="status" className="text-muted-foreground text-sm">
              {k('recording')}
            </p>
          )}
          {problem && (
            <p role="alert" className="text-destructive flex items-center gap-2 text-sm">
              <AlertTriangle aria-hidden className="size-4 shrink-0" />
              {problem}
            </p>
          )}
        </div>
        <SettingRow
          label={k('floating')}
          hint={k(state === 'noFloating' ? 'floatingUnsupported' : 'floatingHint')}
          checked={on && state !== 'noFloating'}
          disabled={!on || state === 'noFloating'}
        />
        <SettingRow label={k('login')} hint={k('loginHint')} checked={false} disabled={!on} />
      </div>
    </section>
  )
}

/** Drawn in place rather than as a live dialog. */
export function QuickAccessNotice() {
  const { t } = useTranslation()
  const k = (key: string) => t(`screens.translate.access.${key}`)
  return (
    <div className="bg-background max-w-md space-y-3 rounded-lg border p-6 shadow-lg">
      <h3 className="text-lg font-semibold">{k('closedTitle')}</h3>
      <p className="text-muted-foreground text-sm">{k('closedBody')}</p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button size="sm">{k('ok')}</Button>
      </div>
    </div>
  )
}
