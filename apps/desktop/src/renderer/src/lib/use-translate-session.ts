import i18next from 'i18next'
import { resolveLocale } from '@engclaw/i18n'
import { createTranslateSession, type TranslateSession } from '@/lib/translate-session'

let session: TranslateSession | undefined

/** One session per window, created on first use (after i18n has started). */
export function translateSession(): TranslateSession {
  return (session ??= createTranslateSession(
    {
      run: (request) => window.engclaw.translate.run(request),
      cancel: (requestId) => window.engclaw.translate.cancel(requestId),
      analyze: (request) => window.engclaw.translate.analyze(request),
      cancelAnalyze: (requestId) => window.engclaw.translate.cancelAnalyze(requestId),
    },
    localStorage,
    resolveLocale([i18next.language]),
    // Explanations follow the interface language, also after it is changed.
    () => resolveLocale([i18next.language]),
  ))
}
