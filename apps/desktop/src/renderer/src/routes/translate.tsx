import { History } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { useLayout } from '@/components/screens/shell'
import { HistoryPanel } from '@/components/translate/history-panel'
import { QuickAccessPrompt } from '@/components/translate/quick-access-prompt'
import { Translator } from '@/components/translate/translator'
import { Button } from '@/components/ui/button'

/** Translate or correct with the AI provider (ENGC-226, 227, 228, 233). */
export function TranslatePage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const layout = useLayout()
  const [history, setHistory] = useState(false)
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
      <QuickAccessPrompt />
      {history && (
        <HistoryPanel onClose={() => setHistory(false)} className="w-72 shrink-0 border-s" />
      )}
    </div>
  )
}
