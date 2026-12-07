import { History } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import { useLayout } from '@/components/screens/shell'
import { HistoryPanel } from '@/components/translate/history-panel'
import { Translator } from '@/components/translate/translator'
import { Button } from '@/components/ui/button'
import { translateSession } from '@/lib/use-translate-session'

/** Translate or correct with the AI provider (ENGC-226, 227, 228, 233). */
export function TranslatePage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const layout = useLayout()
  const [history, setHistory] = useState(false)
  const [params, setParams] = useSearchParams()
  const { key } = useLocation()
  const handoff = params.has('handoff')
  // "Open in app" in the quick window: show what it had on screen, then forget the parameter.
  // The main process gives the entry out once, so it is shown even if this effect was cleaned up
  // meanwhile (StrictMode, or the parameter being cleared): the session outlives the page.
  useEffect(() => {
    if (!handoff) return
    void window.engclaw.translate.takeHandoff().then((entry) => {
      if (entry) translateSession().show(entry)
      setParams({}, { replace: true })
    })
  }, [handoff, key, setParams])
  return (
    <div className="flex h-full" data-testid="translate-page">
      <div className="relative min-w-0 flex-1 overflow-auto p-4">
        <div className="mx-auto max-w-6xl">
          <Translator
            stacked={history && layout === 'compact'}
            onSettings={() => void navigate('/settings?tab=agent')}
            actions={
              <Button
                size="sm"
                variant="outline"
                data-testid="translate-history-toggle"
                aria-expanded={history}
                onClick={() => setHistory((open) => !open)}
              >
                <History />
                {t('translator.history.title')}
              </Button>
            }
          />
        </div>
      </div>
      {history && (
        <HistoryPanel onClose={() => setHistory(false)} className="w-72 shrink-0 border-s" />
      )}
    </div>
  )
}
