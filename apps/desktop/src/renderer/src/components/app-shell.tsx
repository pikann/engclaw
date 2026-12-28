import {
  LearningLanguageProvider,
  LearningLanguageSelect,
  useLearningLanguage,
} from '@/lib/learning-language'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Outlet, useLocation, useNavigate } from 'react-router'
import { GameActivityBadge } from '@/components/game-activity-badge'
import { LanguageModelsOffer } from '@/components/language-models-offer'
import { PracticeScreen } from '@/components/practice-screen'
import { WordLookupProvider } from '@/components/word-lookup-dialog'
import { AppShell, useLayout, type NavKey } from '@/components/screens/shell'
import { footerModelsStatus, modelsSummary } from '@/lib/model-download'
import { useLlmStatus } from '@/lib/use-llm-status'
import { useSyncStatus } from '@/lib/use-sync-status'
import { useEngclawStatus } from '@/lib/use-engclaw-status'
import { useModelQueue } from '@/lib/use-model-queue'
import { useModels } from '@/lib/use-models'

const TITLES: Record<string, NavKey> = {
  '/': 'home',
  '/practice': 'practice',
  '/shadowing': 'shadowing',
  '/dictation': 'dictation',
  '/converse': 'converse',
  '/game': 'game',
  '/sounds': 'sounds',
  '/translate': 'translate',
  '/writing': 'writing',
  '/dictionary': 'dictionary',
  '/flashcards': 'flashcards',
  '/history': 'history',
  '/settings': 'settings',
}

/** Download percent while any model is downloading, otherwise null. */
function useModelsStatus(): { percent: number | null; missing: boolean; outdated: boolean } {
  const { models, progress } = useModels()
  const summary = modelsSummary(models ?? [], progress, useModelQueue())
  const status = footerModelsStatus(models)
  return {
    percent: summary.status === 'downloading' ? summary.aggregate.percent : null,
    missing: status === 'missing',
    outdated: status === 'update',
  }
}

function useMic(): 'ready' | 'missing' {
  const [mic, setMic] = useState<'ready' | 'missing'>('ready')
  useEffect(() => {
    const check = () =>
      void navigator.mediaDevices
        ?.enumerateDevices()
        .then((d) => setMic(d.some((x) => x.kind === 'audioinput') ? 'ready' : 'missing'))
        .catch(() => setMic('missing'))
    check()
    navigator.mediaDevices?.addEventListener('devicechange', check)
    return () => navigator.mediaDevices?.removeEventListener('devicechange', check)
  }, [])
  return mic
}

/**
 * The real app chrome. Practice is rendered here rather than as a route element so it stays
 * mounted (and an in-flight recording or analysis survives) while the user visits other pages.
 */
export function AppLayout() {
  return (
    <LearningLanguageProvider>
      <LearningAppLayout />
    </LearningLanguageProvider>
  )
}

function LearningAppLayout() {
  const learningLanguage = useLearningLanguage()
  // Kept here, above the part that is remounted for each language.
  const [atStart] = useState(learningLanguage)
  const [switched, setSwitched] = useState(false)
  if (!switched && learningLanguage !== atStart) setSwitched(true)
  const { t } = useTranslation()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  // The tray, the quick window and the floating button open pages here.
  useEffect(() => window.engclaw.quick.onNavigate(({ route }) => void navigate(route)), [navigate])
  const layout = useLayout()
  const models = useModelsStatus()
  const mic = useMic()
  const sync = useSyncStatus()
  const [account] = useEngclawStatus()
  // Re-read on navigation, and after Settings changes it.
  const llm = useLlmStatus(pathname)
  const provider =
    !llm || llm.active === 'none'
      ? null
      : llm.active === 'engclaw'
        ? 'Engclaw AI'
        : (llm.model ?? llm.baseUrl)
  // Nested routes (a chapter) belong to the sidebar entry above them.
  const section = pathname.replace(/^(\/(?:game|sounds|flashcards))\/.*$/, '$1')
  const active = TITLES[section] ?? 'home'
  const onPractice = pathname === '/practice'
  const fullBleed =
    pathname === '/shadowing' ||
    pathname === '/dictation' ||
    pathname === '/converse' ||
    pathname === '/dictionary' ||
    section === '/flashcards' ||
    pathname === '/translate' ||
    pathname === '/writing' ||
    section === '/sounds' ||
    pathname.startsWith('/game/chapter/')
  const known = section in TITLES
  return (
    <WordLookupProvider key={learningLanguage}>
      <a
        href="#main-content"
        onClick={(e) => {
          e.preventDefault()
          document.getElementById('main-content')?.focus()
        }}
        className="bg-background text-foreground focus-visible:ring-ring/50 sr-only z-50 rounded-md px-3 py-2 text-sm font-medium focus:not-sr-only focus:fixed focus:top-2 focus:start-2 focus-visible:ring-[3px]"
      >
        {t('skipToContent')}
      </a>
      <div className="h-screen">
        <AppShell
          linked
          actions={
            <>
              <GameActivityBadge />
              <LearningLanguageSelect />
            </>
          }
          layout={layout}
          active={active}
          hidden={learningLanguage === 'en' ? [] : ['sounds', 'writing']}
          mic={mic}
          provider={provider}
          sync={sync}
          usage={account?.state === 'signed-in' ? account.entitlements : null}
          modelsPercent={models.percent}
          modelsMissing={models.missing}
          modelsOutdated={models.outdated}
          title={known ? t(`screens.shell.${active}`) : t('screens.shell.comingSoon')}
        >
          <main id="main-content" tabIndex={-1} className="flex h-full flex-col outline-none">
            {/* Home has its own notice about models. */}
            <LanguageModelsOffer switched={switched && pathname !== '/'} />
            <div className="min-h-0 flex-1">
              <div hidden={!onPractice} className="h-full">
                <PracticeScreen />
              </div>
              {!onPractice && (
                <div className={fullBleed ? 'h-full' : 'h-full overflow-auto p-6'}>
                  <Outlet />
                </div>
              )}
            </div>
          </main>
        </AppShell>
      </div>
    </WordLookupProvider>
  )
}
