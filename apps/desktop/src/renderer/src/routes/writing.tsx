import { FilePlus2, History, PenLine } from 'lucide-react'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { useLayout } from '@/components/screens/shell'
import { ErrorState, Message } from '@/components/translate/result-view'
import { Button } from '@/components/ui/button'
import { LiveRegion } from '@/components/ui/live-region'
import { Skeleton } from '@/components/ui/skeleton'
import { WritingEditor } from '@/components/writing/editor'
import { WritingFeedbackView } from '@/components/writing/feedback'
import { PiecesPanel } from '@/components/writing/pieces-panel'
import { useLlmStatus } from '@/lib/use-llm-status'
import { writingSession, type WritingFailureState } from '@/lib/writing-session'
import { cn } from '@/lib/utils'

/** Write, then get IELTS-style feedback from the AI provider (ENGC-318). */
export function WritingPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const layout = useLayout()
  const [history, setHistory] = useState(false)
  const session = writingSession()
  const state = useSyncExternalStore(session.subscribe, session.get)
  const llm = useLlmStatus()
  const noProvider =
    llm?.active === 'none' ||
    state.error?.code === 'NO_PROVIDER' ||
    state.rewriteError?.code === 'NO_PROVIDER'
  useEffect(() => {
    void session.reload()
    return () => void session.flush()
  }, [session])
  const onSettings = () => void navigate('/settings?tab=agent')
  const attempt = state.attempts.find((a) => a.id === state.shown)

  const loading = (cancel: () => void) => (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-muted-foreground text-sm">{t('translator.loading')}</span>
        <Button size="sm" variant="outline" data-testid="writing-cancel" onClick={cancel}>
          {t('translator.cancel')}
        </Button>
      </div>
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} className="h-24 w-full rounded-xl" />
      ))}
    </div>
  )

  const error = ({ code, detail }: WritingFailureState, retry: () => void) =>
    code === 'NO_PROVIDER' || code === 'CANCELLED' ? null : (
      <ErrorState
        code={code}
        detail={detail}
        text={
          code === 'BAD_OUTPUT'
            ? { title: t('writing.badOutputTitle'), body: t('translator.error.failedBody') }
            : undefined
        }
        onRetry={retry}
        onSettings={onSettings}
      />
    )

  const results = state.checking ? (
    loading(session.cancelCheck)
  ) : (
    <div className="space-y-4">
      {noProvider && (
        <Message
          icon={PenLine}
          title={t('translator.noProviderTitle')}
          body={t('writing.noProviderBody')}
          action={
            <Button size="sm" data-testid="writing-setup" onClick={onSettings}>
              {t('translator.setup')}
            </Button>
          }
        />
      )}
      {state.error && error(state.error, () => void session.check())}
      {attempt ? (
        <WritingFeedbackView
          key={attempt.id}
          type={state.type}
          attempts={state.attempts}
          attempt={attempt}
          onShow={session.show}
          rewrite={
            state.rewriting ? (
              loading(session.cancelRewrite)
            ) : (
              <>
                {state.rewriteError && error(state.rewriteError, () => void session.rewrite())}
                <Button
                  size="sm"
                  variant="outline"
                  data-testid="writing-rewrite"
                  disabled={noProvider}
                  onClick={() => void session.rewrite()}
                >
                  {t('writing.writeImproved')}
                </Button>
              </>
            )
          }
        />
      ) : (
        !noProvider &&
        !state.error && (
          <Message icon={PenLine} title={t('writing.emptyTitle')} body={t('writing.emptyBody')} />
        )
      )}
    </div>
  )

  return (
    <div className="flex h-full" data-testid="writing-page">
      <div className="@container relative min-w-0 flex-1 overflow-auto p-4">
        <div className="mx-auto max-w-6xl space-y-3">
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              size="sm"
              variant="outline"
              data-testid="writing-new"
              onClick={() => void session.start()}
            >
              <FilePlus2 />
              {t('writing.newPiece')}
            </Button>
            <Button
              size="sm"
              variant="outline"
              data-testid="writing-history-toggle"
              aria-expanded={history}
              onClick={() => setHistory((open) => !open)}
            >
              <History />
              {t('writing.history')}
            </Button>
          </div>
          <div
            className={cn(
              'grid grid-cols-1 items-start gap-4',
              !(history && layout === 'compact') && '@3xl:grid-cols-2',
            )}
          >
            <WritingEditor state={state} session={session} blocked={noProvider} />
            <div className="min-w-0">{results}</div>
          </div>
          <LiveRegion visuallyHidden>
            {state.checking || state.rewriting ? t('translator.loading') : ''}
          </LiveRegion>
        </div>
      </div>
      {history && (
        <PiecesPanel
          session={session}
          current={state.id}
          onClose={() => setHistory(false)}
          className="w-72 shrink-0 border-s"
        />
      )}
    </div>
  )
}
