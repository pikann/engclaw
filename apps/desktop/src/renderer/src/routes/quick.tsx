import { ExternalLink, History, Pin, ScanText, X } from 'lucide-react'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { HistoryPanel } from '@/components/translate/history-panel'
import { QuickDictionary } from '@/components/translate/quick-dictionary'
import { Translator } from '@/components/translate/translator'
import { Button } from '@/components/ui/button'
import { Logo } from '@/components/ui/logo'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { TooltipProvider } from '@/components/ui/tooltip'
import { WordLookupProvider } from '@/components/word-lookup-dialog'
import { LearningLanguageProvider } from '@/lib/learning-language'
import { notifyLlmChanged } from '@/lib/llm-events'
import { setThemePreference } from '@/lib/theme'
import { analyzable } from '@/lib/translate-session'
import { useQuickAccess } from '@/lib/use-quick-access'
import { translateSession } from '@/lib/use-translate-session'

const TAB_KEY = 'engclaw.quick.tab'
const TABS = ['translate', 'dictionary'] as const
type Tab = (typeof TABS)[number]
/** Where typing goes in either tab. */
const INPUT = '[data-testid="translate-text"], [data-testid="dictionary-search"]'

/** The compact window of quick access: translate or look a word up (ENGC-230). */
export function QuickPage() {
  const { t } = useTranslation()
  const quickAccess = useQuickAccess()
  const pinned = quickAccess?.pinned ?? false
  const defaultAction = quickAccess?.settings.defaultAction ?? 'translate'
  const session = translateSession()
  const mode = useSyncExternalStore(session.subscribe, () => session.get().mode)
  // The window opens on the chosen action; a result on screen keeps its own.
  const opening = useRef(defaultAction)
  opening.current = defaultAction
  const startOnDefault = () => {
    const { text, phase, analysis } = session.get()
    if (!text.trim() && phase !== 'running' && analysis.phase !== 'running')
      session.setMode(opening.current)
  }
  useEffect(startOnDefault, [defaultAction, session])
  const [history, setHistory] = useState(false)
  const [tab, setTab] = useState<Tab>(() =>
    localStorage.getItem(TAB_KEY) === 'dictionary' ? 'dictionary' : 'translate',
  )
  // The window is hidden rather than reloaded, and the languages are read only when their provider
  // mounts: it starts afresh when they were changed in the main window. Typed text is kept.
  const [generation, setGeneration] = useState(0)
  const languages = useRef<string>(undefined)
  const choose = (next: string) => {
    localStorage.setItem(TAB_KEY, next)
    setTab(next as Tab)
    // After the tab's content is there.
    requestAnimationFrame(() => document.querySelector<HTMLElement>(INPUT)?.focus())
  }

  useEffect(() => {
    // Settings changed in the main window are picked up each time this window is used.
    const readSettings = () =>
      void window.engclaw.app.getSettings().then((s) => {
        setThemePreference(s.theme)
        const now = `${s.learningLanguage}/${s.pronunciationGuideLanguage}`
        if (languages.current && languages.current !== now) setGeneration((n) => n + 1)
        languages.current = now
      })
    readSettings()
    const refresh = () => {
      readSettings()
      startOnDefault()
      notifyLlmChanged()
      document.querySelector<HTMLElement>(INPUT)?.focus()
    }
    const onKey = (e: KeyboardEvent) => {
      // A dialog that is open takes Escape for itself; a running analysis is cancelled first.
      if (e.key !== 'Escape' || e.defaultPrevented) return
      if (session.get().analysis.phase === 'running') session.cancelAnalysis()
      else void window.engclaw.quick.hide()
    }
    window.addEventListener('focus', refresh)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('focus', refresh)
      window.removeEventListener('keydown', onKey)
    }
    // Only the first render's handlers are needed: they read the session when called.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const open = (route: string) => void window.engclaw.quick.openMain(route)
  /** The main window gets the result on screen, so it is shown there without asking again. */
  const openApp = () => {
    const shown = session.shown()
    if (shown) void window.engclaw.quick.openMain('/translate?handoff=1', shown)
    else open('/translate')
  }
  const toggleAnalyze = () => {
    if (mode === 'analyze') return session.setMode('translate')
    const state = session.get()
    const fresh = state.analysis.ran?.text !== state.text.trim()
    if (analyzable(state) && fresh) void session.analyze()
    else session.setMode('analyze')
    choose('translate')
  }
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
    <LearningLanguageProvider key={generation}>
      <TooltipProvider>
        <div className="bg-background flex h-screen flex-col overflow-hidden" data-testid="quick">
          <header className="flex h-10 shrink-0 items-center gap-1 border-b ps-3 pe-1 [-webkit-app-region:drag]">
            <Logo className="text-primary h-4" />
            <h1 className="min-w-0 flex-1 truncate ps-1 text-sm font-semibold">
              {t('translator.quick.title')}
            </h1>
            {tool(t('translator.quick.analyze'), <ScanText />, toggleAnalyze, mode === 'analyze')}
            {tool(t('translator.history.title'), <History />, () => setHistory((h) => !h), history)}
            {tool(
              t('translator.quick.pin'),
              <Pin />,
              () => void window.engclaw.quick.pin(!pinned),
              pinned,
            )}
            {tool(t('translator.quick.openApp'), <ExternalLink />, openApp)}
            {tool(t('translator.quick.close'), <X />, () => void window.engclaw.quick.hide())}
          </header>
          {history ? (
            <HistoryPanel onClose={() => setHistory(false)} className="min-h-0 flex-1" />
          ) : (
            <main className="relative min-h-0 flex-1 overflow-auto p-3">
              <WordLookupProvider inline>
                <Tabs value={tab} onValueChange={choose} className="gap-3">
                  <TabsList className="w-full">
                    {TABS.map((name) => (
                      <TabsTrigger key={name} value={name} data-testid={`quick-tab-${name}`}>
                        {t(`screens.shell.${name}`)}
                      </TabsTrigger>
                    ))}
                  </TabsList>
                  <TabsContent value="translate">
                    <Translator compact onSettings={() => open('/settings?tab=agent')} />
                  </TabsContent>
                  <TabsContent value="dictionary">
                    <QuickDictionary />
                  </TabsContent>
                </Tabs>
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
