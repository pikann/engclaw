/** The pages of the website that the app opens: the signed-in account area and the plans. */
export type SitePage = 'account' | 'pricing'

/**
 * Address of a website page in the language of the app. The site uses the app's language tags, lower case as the
 * address prefix, and no prefix for English (engclaw-web `config/site.json`).
 */
export function siteUrl(page: SitePage, language: string): string {
  const prefix = language === 'en' || language === '' ? '' : `/${language.toLowerCase()}`
  return `https://www.engclaw.org${prefix}/${page}`
}
