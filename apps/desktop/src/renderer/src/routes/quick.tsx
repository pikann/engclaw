import { ExternalLink, History, Pin, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { HistoryPanel } from '@/components/translate/history-panel'
import { Translator } from '@/components/translate/translator'
import { Button } from '@/components/ui/button'
import { Logo } from '@/components/ui/logo'
import { TooltipProvider } from '@/components/ui/tooltip'
import { WordLookupProvider } from '@/components/word-lookup-dialog'
import { LearningLanguageProvider } from '@/lib/learning-language'
import { notifyLlmChanged } from '@/lib/llm-events'
import { setThemePreference } from '@/lib/theme'
import { useQuickAccess } from '@/lib/use-quick-access'

/** The compact quick translate window (ENGC-230). */
export function QuickPage() {
  const { t } = useTranslation()
  const pinned = useQuickAccess()?.pinned ?? false
  const [history, setHistory] = useState(false)

  useEffect(() => {
    // Settings changed in the main window are picked up each time this window is used.
    const refresh = () => {
      void window.engclaw.app.getSettings().then((s) => setThemePreference(s.theme))
      notifyLlmChanged()
      document.querySelector<HTMLTextAreaElement>('[data-testid="translate-text"]')?.focus()
    }
    const onKey = (e: KeyboardEvent) => {
      // A dialog that is open takes Escape for itself.
      if (e.key === 'Escape' && !e.defaultPrevented) void window.engclaw.quick.hide()
    }
    window.addEventListener('focus', refresh)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('focus', refresh)
      window.removeEventListener('keydown', onKey)
    }
  }, [])

  const open = (route: string) => void window.engclaw.quick.openMain(route)
  const tool = (label: string, icon: React.ReactNode, onClick: () => void, pressed?: boolean) => (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      className="aria-pressed:bg-primary-soft [-webkit-app-region:no-drag]"
      onClick={onClick}
    >
      {icon}
    </Button>
  )

  return (
    <LearningLanguageProvider>
      <TooltipProvider>
        <div className="bg-background flex h-screen flex-col overflow-hidden" data-testid="quick">
          <header className="flex h-10 shrink-0 items-center gap-1 border-b ps-3 pe-1 [-webkit-app-region:drag]">
            <Logo className="text-primary h-4" />
            <h1 className="min-w-0 flex-1 truncate ps-1 text-sm font-semibold">
              {t('translator.quick.title')}
            </h1>
            {tool(t('translator.history.title'), <History />, () => setHistory((h) => !h), history)}
            {tool(
              t('translator.quick.pin'),
              <Pin />,
              () => void window.engclaw.quick.pin(!pinned),
              pinned,
            )}
            {tool(t('translator.quick.openApp'), <ExternalLink />, () => open('/translate'))}
            {tool(t('translator.quick.close'), <X />, () => void window.engclaw.quick.hide())}
          </header>
          {history ? (
            <HistoryPanel onClose={() => setHistory(false)} className="min-h-0 flex-1" />
          ) : (
            <main className="relative min-h-0 flex-1 overflow-auto p-3">
              <WordLookupProvider inline>
                <Translator compact onSettings={() => open('/settings?tab=agent')} />
              </WordLookupProvider>
            </main>
          )}
          <p className="text-muted-foreground shrink-0 border-t px-3 py-1 text-xs">
            {t('translator.quick.hint')}
          </p>
        </div>
      </TooltipProvider>
    </LearningLanguageProvider>
  )
}
