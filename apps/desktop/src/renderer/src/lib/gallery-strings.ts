import i18next, { type i18n as I18n } from 'i18next'
import gallery from '@engclaw/i18n/gallery/en.json'

/**
 * Text that only the dev galleries (`/screens-*`, `/design-system`) show. It lives outside
 * `packages/i18n/locales`, so it is never translated, shipped to translators, or counted for
 * completeness. Other languages fall back to this English text.
 */
export function addGalleryStrings(
  instance: I18n = i18next,
  transform: (strings: object) => object = (s) => s,
): void {
  instance.addResourceBundle('en', 'common', transform(gallery), true, false)
}
