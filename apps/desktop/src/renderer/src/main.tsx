import { EnglishContentOnly } from '@/components/english-content-only'
import { StrictMode, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { useTranslation } from 'react-i18next'
import { Direction } from 'radix-ui'
import { isLocale, localeDir } from '@engclaw/i18n'
import { createHashRouter, RouterProvider } from 'react-router'
import { AppLayout } from '@/components/app-shell'
import { OnboardingGate } from '@/components/onboarding/onboarding-gate'
import { ComingSoon, Home } from '@/routes/home'
import { ConversePage } from '@/routes/converse'
import { DictionaryPage } from '@/routes/dictionary'
import { FlashcardPlayPage } from '@/routes/flashcard-play'
import { FlashcardSpeakPage } from '@/routes/flashcard-speak'
import { FlashcardsPage } from '@/routes/flashcards'
import { GameChapterPage } from '@/routes/game-chapter'
import { GameMapPage } from '@/routes/game-map'
import { HistoryPage } from '@/routes/history'
import { ShadowingPage } from '@/routes/shadowing'
import { SoundChapterPage } from '@/routes/sound-chapter'
import { IpaLearningPage } from '@/routes/sounds'
import { SettingsPage } from '@/routes/settings'
import { SetupPage } from '@/routes/setup'
import { WritingPage } from '@/routes/writing'
import { TranslatePage } from '@/routes/translate'
import { FloatingPage } from '@/routes/floating'
import { QuickPage } from '@/routes/quick'
import { LocalApiMicPage } from '@/routes/local-api-mic'
import { ErrorBoundary } from '@/components/error-boundary'
import { Toaster } from '@/components/ui/toaster'
import { StarPrompt } from '@/components/star-prompt'
import { MenuLanguagePicker } from '@/components/language-switcher'
import { initI18n } from '@/lib/i18n'
import { setThemePreference, useTheme, useThemePreference } from '@/lib/theme'
import './index.css'

// The kitchen-sink route is dev/test only: the flag is a build-time constant, so it is
// tree-shaken out of release builds.
const showDesignSystem = import.meta.env.DEV || import.meta.env.VITE_DESIGN_SYSTEM === '1'

const router = createHashRouter([
  {
    path: '/',
    element: (
      <OnboardingGate>
        <AppLayout />
      </OnboardingGate>
    ),
    children: [
      { index: true, element: <Home /> },
      { path: 'practice', element: null },
      { path: 'shadowing', element: <ShadowingPage key="shadowing" /> },
      { path: 'dictation', element: <ShadowingPage key="dictation" mode="dictation" /> },
      { path: 'converse', element: <ConversePage /> },
      { path: 'translate', element: <TranslatePage /> },
      {
        path: 'writing',
        element: (
          <EnglishContentOnly>
            <WritingPage />
          </EnglishContentOnly>
        ),
      },
      { path: 'dictionary', element: <DictionaryPage /> },
      { path: 'flashcards', element: <FlashcardsPage /> },
      { path: 'flashcards/:setId/play/:cardId', element: <FlashcardPlayPage /> },
      { path: 'flashcards/speak', element: <FlashcardSpeakPage /> },
      {
        path: 'game',
        element: (
          <EnglishContentOnly>
            <GameMapPage />
          </EnglishContentOnly>
        ),
      },
      {
        path: 'game/chapter/:order',
        element: (
          <EnglishContentOnly>
            <GameChapterPage />
          </EnglishContentOnly>
        ),
      },
      {
        path: 'sounds',
        element: (
          <EnglishContentOnly>
            <IpaLearningPage />
          </EnglishContentOnly>
        ),
      },
      {
        path: 'sounds/:id',
        element: (
          <EnglishContentOnly>
            <SoundChapterPage />
          </EnglishContentOnly>
        ),
      },
      { path: 'history', element: <HistoryPage /> },
      { path: 'settings', element: <SettingsPage /> },
      { path: '*', element: <ComingSoon /> },
    ],
  },
  { path: '/setup', element: <SetupPage /> },
  // The windows of quick access.
  { path: '/quick', element: <QuickPage /> },
  { path: '/floating', element: <FloatingPage /> },
  // The hidden window that records for the Local API.
  { path: '/local-api-mic', element: <LocalApiMicPage /> },
  ...(showDesignSystem
    ? [
        {
          path: '/dev/ping',
          lazy: async () => ({ Component: (await import('@/routes/dev-ping')).DevPing }),
        },
        {
          path: '/design-system',
          lazy: async () => ({ Component: (await import('@/routes/design-system')).DesignSystem }),
        },
        {
          path: '/screens/core',
          lazy: async () => ({ Component: (await import('@/routes/screens-core')).ScreensCore }),
        },
        {
          path: '/screens/agent',
          lazy: async () => ({ Component: (await import('@/routes/screens-agent')).ScreensAgent }),
        },
        {
          path: '/screens/game',
          lazy: async () => ({ Component: (await import('@/routes/screens-game')).ScreensGame }),
        },
        {
          path: '/screens/dictionary',
          lazy: async () => ({
            Component: (await import('@/routes/screens-dictionary')).ScreensDictionary,
          }),
        },
        {
          path: '/screens/setup',
          lazy: async () => ({ Component: (await import('@/routes/screens-setup')).ScreensSetup }),
        },
        {
          path: '/screens/voice',
          lazy: async () => ({ Component: (await import('@/routes/screens-voice')).ScreensVoice }),
        },
        {
          path: '/screens/coaching',
          lazy: async () => ({
            Component: (await import('@/routes/screens-coaching')).ScreensCoaching,
          }),
        },
        {
          path: '/screens/flashcards',
          lazy: async () => ({
            Component: (await import('@/routes/screens-flashcards')).ScreensFlashcards,
          }),
        },
        {
          path: '/screens/translate',
          lazy: async () => ({
            Component: (await import('@/routes/screens-translate')).ScreensTranslate,
          }),
        },
      ]
    : []),
])

/** Gives Radix components (menus, selects, tooltips, tabs) the direction of the UI language. */
function DirectionRoot({ children }: { children: React.ReactNode }) {
  const { i18n } = useTranslation()
  const dir = isLocale(i18n.language) ? localeDir(i18n.language) : 'ltr'
  return <Direction.Provider dir={dir}>{children}</Direction.Provider>
}

/** Applies the persisted theme preference (system / light / dark) to <html>. */
function ThemeRoot({ children }: { children: React.ReactNode }) {
  const pref = useThemePreference()
  useTheme(pref)
  useEffect(() => {
    void window.engclaw.app.getSettings().then((s) => setThemePreference(s.theme))
  }, [])
  return children
}

// The small windows of quick access show none of the app-wide prompts.
const mainWindow = !/^#\/(quick|floating|local-api-mic)/.test(location.hash)
document.documentElement.classList.toggle('small-window', !mainWindow)

void initI18n().then(() =>
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <DirectionRoot>
        <ThemeRoot>
          <ErrorBoundary>
            <RouterProvider router={router} />
          </ErrorBoundary>
          {mainWindow && (
            <>
              <Toaster />
              <StarPrompt />
              <MenuLanguagePicker />
            </>
          )}
        </ThemeRoot>
      </DirectionRoot>
    </StrictMode>,
  ),
)
