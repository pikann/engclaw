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
    },
    localStorage,
    resolveLocale([i18next.language]),
  ))
}
