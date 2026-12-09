/**
 * The page the system browser shows after sign-in sends it back to the loopback address. It is
 * served by the app itself: no script, no network, nothing loaded from elsewhere (the logo is
 * inline), and it follows the system light/dark setting.
 */
export interface CallbackText {
  /** Interface language and direction of the app. */
  lang: string
  dir: 'ltr' | 'rtl'
  signedIn: { title: string; body: string }
  notFinished: { title: string; body: string }
  failed: { title: string; body: string }
}

export type CallbackKind = 'signedIn' | 'notFinished' | 'failed'

export const DEFAULT_CALLBACK_TEXT: CallbackText = {
  lang: 'en',
  dir: 'ltr',
  signedIn: {
    title: 'You are signed in',
    body: 'Your Engclaw account is connected. You can close this tab and go back to the app.',
  },
  notFinished: {
    title: 'Sign-in did not finish',
    body: 'Nothing was changed. Go back to Engclaw to try again. You can close this tab.',
  },
  failed: {
    title: 'Sign-in failed',
    body: 'Go back to Engclaw and start the sign-in again. You can close this tab.',
  },
}

// The logo mark, from apps/desktop/build/logo.svg (viewBox 336 x 268).
const LOGO =
  '<path d="M155 127.497C155 136.333 147.837 143.497 139 143.497C130.163 143.497 123 136.333 123 127.497C123 118.66 130.163 111.497 139 111.497C147.837 111.497 155 118.66 155 127.497Z"/><path d="M161.5 193.497V267.497C129.167 248.83 63.5 210.997 60 208.997C56.6832 207.101 55.5 203.497 55.5 200.997V183.497C55.5 179.097 58.5 175.506 60 174.497C68.6667 168.663 87.1 156.297 91.5 153.497C95.9 150.697 100.63 152.414 102.5 153.497C118.333 162.663 151.275 181.15 155.5 183.497C160 185.997 161.5 190.997 161.5 193.497Z"/><path d="M57 81.9968V104.497L102.5 72.9968C109 67.9968 115.5 68.9968 113.5 82.9968C110.089 106.874 94 129.32 83.5 136.497C70.3333 145.497 42.8 164.297 38 167.497C33.2 170.697 28.5 169.413 26 167.997C21 165.163 9.5 159.497 5.5 153.497C1.88805 148.079 0 144.997 0 138.997V85.9968C0 75.5968 9.5 64.757 15 60.9968C31.3333 49.8301 65.4 26.5968 71 22.9968C78 18.4968 88.2143 17.9968 90 20.4968C92 23.2968 90.8333 26.3301 90 27.4968C79.3333 43.8301 57.9 76.7968 57.5 77.9968C57.1 79.1968 57 81.1635 57 81.9968Z"/><path d="M180.5 127.994C180.5 136.83 187.663 143.994 196.5 143.994C205.337 143.994 212.5 136.83 212.5 127.994C212.5 119.157 205.337 111.994 196.5 111.994C187.663 111.994 180.5 119.157 180.5 127.994Z"/><path d="M174 193.994V267.994C206.333 249.327 272 211.494 275.5 209.494C278.817 207.598 280 203.994 280 201.494V183.994C280 179.594 277 176.003 275.5 174.994C266.833 169.16 248.4 156.794 244 153.994C239.6 151.194 234.87 152.911 233 153.994C217.167 163.16 184.225 181.646 180 183.994C175.5 186.494 174 191.494 174 193.994Z"/><path d="M278.5 82.4936V104.994L233 73.4936C226.5 68.4936 220 69.4936 222 83.4936C225.411 107.371 241.5 129.816 252 136.994C265.167 145.994 292.7 164.794 297.5 167.994C302.3 171.194 307 169.91 309.5 168.494C314.5 165.66 326 159.994 330 153.994C333.612 148.576 335.5 145.494 335.5 139.494V86.4936C335.5 76.0936 326 65.2538 320.5 61.4936C304.167 50.3269 270.1 27.0936 264.5 23.4936C257.5 18.9936 247.286 18.4936 245.5 20.9936C243.5 23.7936 244.667 26.8269 245.5 27.9936C256.167 44.3269 277.6 77.2936 278 78.4936C278.4 79.6936 278.5 81.6603 278.5 82.4936Z"/><path d="M161.5 9C165.7 -3 170.3 -3 174.5 9C179.75 24 183 27.25 198 32.5C210 36.7 210 41.3 198 45.5C183 50.75 179.75 54 174.5 69C170.3 81 165.7 81 161.5 69C156.25 54 153 50.75 138 45.5C126 41.3 126 36.7 138 32.5C153 27.25 156.25 24 161.5 9Z"/>'

const ICONS: Record<CallbackKind, string> = {
  signedIn:
    '<path d="M6 12.5l4 4 8-9" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" fill="none"/>',
  notFinished:
    '<path d="M12 7v6M12 16.6v.4" stroke-width="2.4" stroke-linecap="round" fill="none"/>',
  failed: '<path d="M8 8l8 8M16 8l-8 8" stroke-width="2.4" stroke-linecap="round" fill="none"/>',
}

const escapeHtml = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

/** Headers for the page: nothing may run in it or be loaded into it. */
export const CALLBACK_PAGE_HEADERS = {
  'content-type': 'text/html; charset=utf-8',
  'cache-control': 'no-store',
  'content-security-policy':
    "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
}

export function renderCallbackPage(
  kind: CallbackKind,
  text: CallbackText = DEFAULT_CALLBACK_TEXT,
): string {
  const { title, body } = text[kind]
  const ok = kind === 'signedIn'
  return `<!doctype html>
<html lang="${escapeHtml(text.lang)}" dir="${text.dir}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>${escapeHtml(title)} · Engclaw</title>
<style>
:root{--bg:#f3f6f6;--card:#fff;--line:#dbe5e5;--ink:#1b2a2a;--muted:#5b6b6b;--brand:#007a7b;--soft:#e3f6f6;--warn:#8a5a00;--warn-soft:#fdf1d8}
@media (prefers-color-scheme:dark){:root{--bg:#0f1717;--card:#162020;--line:#263535;--ink:#e8f0f0;--muted:#9db0b0;--brand:#4fd1d2;--soft:#12383a;--warn:#f3c76b;--warn-soft:#3a2d10}}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;background:var(--bg);color:var(--ink);font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{width:100%;max-width:26rem;background:var(--card);border:1px solid var(--line);border-radius:20px;padding:40px 32px 32px;text-align:center}
.logo{display:block;margin:0 auto 24px;height:34px;width:auto;fill:var(--brand)}
.badge{display:inline-flex;align-items:center;justify-content:center;width:56px;height:56px;border-radius:50%;margin-bottom:16px;background:${ok ? 'var(--soft)' : 'var(--warn-soft)'};stroke:${ok ? 'var(--brand)' : 'var(--warn)'}}
h1{margin:0 0 8px;font-size:1.5rem;line-height:1.3;letter-spacing:-.01em}
p{margin:0;color:var(--muted)}
.brand{margin-top:28px;font-size:.8rem;font-weight:600;letter-spacing:.02em;color:var(--muted)}
</style>
</head>
<body>
<main>
<svg class="logo" viewBox="0 0 336 268" aria-hidden="true" focusable="false">${LOGO}</svg>
<div class="badge"><svg width="28" height="28" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICONS[kind]}</svg></div>
<h1>${escapeHtml(title)}</h1>
<p>${escapeHtml(body)}</p>
<div class="brand">Engclaw</div>
</main>
</body>
</html>
`
}
