import i18next from 'i18next'
import { initReactI18next } from 'react-i18next'
import {
  DEFAULT_LOCALE,
  i18nOptions,
  isLocale,
  localeDir,
  registerPseudoLocale,
} from '@engclaw/i18n'

/** Sets lang and dir on <html> so CSS (:lang, :dir, rtl:) and the platform follow the UI language. */
function applyDocumentLanguage(lng: string): void {
  document.documentElement.lang = lng
  document.documentElement.dir = isLocale(lng) ? localeDir(lng) : 'ltr'
}

/** Initialises i18next with the language persisted by the main process and keeps it in sync. */
export async function initI18n(): Promise<void> {
  if (import.meta.env.DEV || import.meta.env['VITE_DESIGN_SYSTEM'] === '1') registerPseudoLocale()
  const stored = await window.engclaw.settings.getLanguage()
  await i18next.use(initReactI18next).init({
    ...i18nOptions,
    ns: [...i18nOptions.ns],
    lng: isLocale(stored) ? stored : DEFAULT_LOCALE,
  })
  applyDocumentLanguage(i18next.language)
  window.engclaw.settings.onLanguageChanged((language) => {
    if (isLocale(language)) void i18next.changeLanguage(language)
  })
  i18next.on('languageChanged', (lng) => {
    applyDocumentLanguage(lng)
  })
}
