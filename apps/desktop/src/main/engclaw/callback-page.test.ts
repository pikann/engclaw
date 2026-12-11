import { describe, expect, it } from 'vitest'
import {
  CALLBACK_PAGE_HEADERS,
  DEFAULT_CALLBACK_TEXT,
  renderCallbackPage,
  type CallbackText,
} from './callback-page'

describe('callback page', () => {
  it('says what happened for each outcome, in English by default', () => {
    expect(renderCallbackPage('signedIn')).toContain('<h1>You are signed in</h1>')
    expect(renderCallbackPage('notFinished')).toContain('<h1>Sign-in did not finish</h1>')
    expect(renderCallbackPage('failed')).toContain('<h1>Sign-in failed</h1>')
    expect(renderCallbackPage('signedIn')).toContain('<html lang="en" dir="ltr">')
  })

  it('uses the app language and direction, and escapes what it is given', () => {
    const text: CallbackText = {
      ...DEFAULT_CALLBACK_TEXT,
      lang: 'ar',
      dir: 'rtl',
      signedIn: { title: 'a <b> & "c"', body: "x'y" },
    }
    const html = renderCallbackPage('signedIn', text)
    expect(html).toContain('<html lang="ar" dir="rtl">')
    expect(html).toContain('<h1>a &#60;b&#62; &#38; &#34;c&#34;</h1>')
    expect(html).toContain('x&#39;y')
    expect(html).not.toContain('<b>')
  })

  it('carries the logo, follows light and dark, and has no script or remote content', () => {
    const html = renderCallbackPage('signedIn')
    expect(html).toContain('viewBox="0 0 336 268"')
    expect(html).toContain('prefers-color-scheme:dark')
    expect(html).not.toMatch(/<script|<img|<link|https?:\/\//i)
  })

  it('is served so that nothing can run or load in it', () => {
    expect(CALLBACK_PAGE_HEADERS['content-security-policy']).toMatch(/^default-src 'none'/)
    expect(CALLBACK_PAGE_HEADERS['cache-control']).toBe('no-store')
    expect(CALLBACK_PAGE_HEADERS['content-type']).toContain('text/html')
  })
})
