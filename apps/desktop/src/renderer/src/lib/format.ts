import i18next from 'i18next'

/** Formats a number for the interface language, e.g. `1,26` in Vietnamese and `1.26` in English. */
export function formatNumber(
  n: number,
  locale?: string,
  options?: Intl.NumberFormatOptions,
): string {
  return new Intl.NumberFormat(locale, options).format(n)
}

/**
 * Keeps a value that mixes digits and Latin letters (a size, a version) in reading order inside
 * right-to-left text, where it would otherwise come out as `GB 1.50`. Does nothing in
 * left-to-right text, so strings there are unchanged.
 */
export function isolateLtr(text: string): string {
  const rtl = typeof document !== 'undefined' && document.documentElement.dir === 'rtl'
  return rtl ? `\u2066${text}\u2069` : text
}

/** Human-readable byte size in the interface language, e.g. `1.26 GB`. */
export function formatBytes(n: number, locale: string | undefined = i18next.language): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let i = 0
  let v = n
  while (v >= 1000 && i < units.length - 1) {
    v /= 1000
    i++
  }
  const digits = i === 0 ? 0 : v >= 100 ? 0 : 2
  return isolateLtr(
    `${formatNumber(v, locale, { minimumFractionDigits: digits, maximumFractionDigits: digits })} ${units[i]}`,
  )
}

/** Date and time for the interface language. */
export function formatDateTime(value: number | Date, locale?: string): string {
  return new Date(value).toLocaleString(locale)
}
