import { CheckCircle2, Loader2, RotateCw, SpellCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { GrammarFeedback } from '@engclaw/ipc-contract'
import { HearReference } from '@/components/hear-reference'
import { Change, Words } from '@/components/translate/result-view'
import { AgentCard } from '@/components/ui/agent-cards'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import type { ConverseMessage } from '@/lib/converse'
import { diffText } from '@/lib/text-diff'

/** The learner's words with what was fixed struck through and what replaced it underlined. */
function Corrected({
  said,
  corrected,
  language,
}: {
  said: string
  corrected: string
  language: string
}) {
  return (
    <p
      lang={language}
      dir="ltr"
      data-testid="converse-grammar-corrected"
      className="text-sm leading-7 wrap-break-word"
    >
      {diffText(said, corrected, language).map((part, i) =>
        part.kind === 'same' ? (
          <Words key={i} text={part.text} language={language} />
        ) : (
          <Change key={i} kind={part.kind}>
            {part.kind === 'added' ? <Words text={part.text} language={language} /> : part.text}
          </Change>
        ),
      )}
    </p>
  )
}

function Rewrites({
  rewrites,
  language,
}: {
  rewrites: GrammarFeedback['rewrites']
  language: string
}) {
  const { t } = useTranslation()
  return (
    <section className="space-y-1.5">
      <h4 className="text-muted-foreground text-xs font-medium">{t('converse.grammar.natural')}</h4>
      <ul className="space-y-2">
        {rewrites.map((r, i) => (
          <li key={i} className="flex items-start gap-2" data-testid="converse-grammar-rewrite">
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                {r.label && (
                  <Badge variant="secondary" dir="auto" className="whitespace-normal">
                    {r.label}
                  </Badge>
                )}
                <p lang={language} dir="ltr" className="text-sm wrap-break-word">
                  <Words text={r.text} language={language} />
                </p>
              </div>
              {r.note && (
                <p dir="auto" className="text-muted-foreground text-xs wrap-break-word">
                  {r.note}
                </p>
              )}
            </div>
            <HearReference
              text={r.text}
              variant="ghost"
              iconOnly
              label={t('converse.grammar.hear', { text: r.text })}
              testId="converse-grammar-hear"
            />
          </li>
        ))}
      </ul>
    </section>
  )
}

/**
 * Grammar and wording feedback under a learner message (ENGC-278): what to fix and why, and more
 * natural ways to say it. A message that needs nothing gets a small "Looks good".
 */
export function ConverseGrammar({
  message,
  language,
  onRetry,
}: {
  message: ConverseMessage
  language: string
  onRetry: () => void
}) {
  const { t } = useTranslation()
  if (message.grammarStatus === 'checking')
    return (
      <p
        role="status"
        className="text-muted-foreground flex items-center gap-1.5 text-xs"
        data-testid="converse-grammar-checking"
      >
        <Loader2 aria-hidden="true" className="size-3 motion-safe:animate-spin" />
        {t('converse.grammar.checking')}
      </p>
    )
  if (message.grammarStatus === 'failed')
    return (
      <div
        role="status"
        className="text-muted-foreground flex flex-wrap items-center justify-end gap-x-2 text-xs"
        data-testid="converse-grammar-failed"
      >
        <span>
          {t('converse.grammar.failed')}{' '}
          {message.grammarError &&
            message.grammarError !== 'CANCELLED' &&
            t(`converse.grammar.error.${message.grammarError}`)}
        </span>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 text-xs"
          data-testid="converse-grammar-retry"
          onClick={onRetry}
        >
          <RotateCw aria-hidden="true" />
          {t('converse.grammar.retry')}
        </Button>
      </div>
    )
  const feedback = message.grammar
  if (!feedback) return null
  const { alreadyCorrect, corrected, reasons, rewrites } = feedback
  if (alreadyCorrect && rewrites.length === 0)
    return (
      <Badge
        variant="outline"
        className="border-success text-success-soft-foreground bg-success-soft gap-1"
        data-testid="converse-grammar-good"
      >
        <CheckCircle2 aria-hidden="true" className="size-3" />
        {t('converse.grammar.good')}
      </Badge>
    )
  return (
    <AgentCard
      icon={<SpellCheck className="size-4" />}
      title={t(alreadyCorrect ? 'converse.grammar.titleNatural' : 'converse.grammar.title')}
      tone={alreadyCorrect ? 'info' : 'warning'}
      className="w-full max-w-[60ch] space-y-3 p-3"
      data-testid="converse-grammar"
    >
      {alreadyCorrect ? (
        <p className="text-muted-foreground text-xs">{t('converse.grammar.correctBody')}</p>
      ) : (
        <div className="space-y-1.5">
          <Corrected said={message.text} corrected={corrected} language={language} />
          {reasons.length > 0 && (
            <ul className="space-y-1" data-testid="converse-grammar-reasons">
              {reasons.map((r, i) => (
                <li key={i} className="text-xs wrap-break-word">
                  <bdi className="font-medium">
                    {[r.before, r.after].filter(Boolean).join(' → ')}
                  </bdi>{' '}
                  <span dir="auto" className="text-muted-foreground">
                    {r.reason}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {rewrites.length > 0 && <Rewrites rewrites={rewrites} language={language} />}
    </AgentCard>
  )
}
