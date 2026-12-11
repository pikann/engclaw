/** Pure security policy (no Electron imports) so it is unit-testable in Node. See System Architecture §6. */

export const APP_ORIGIN = 'app://engclaw'

/** Only HTTPS URLs may be handed to the OS browser. */
export function isAllowedExternalUrl(raw: string): boolean {
  try {
    const u = new URL(raw)
    return u.protocol === 'https:' && u.username === '' && u.password === ''
  } catch {
    return false
  }
}

/** Hosts of Engclaw's own sites; the sign-in and upgrade pages open only here. */
export const ENGCLAW_HOSTS: readonly string[] = ['auth.engclaw.org', 'www.engclaw.org']

/** An HTTPS URL on the configured sign-in host (or `www.engclaw.org`), for the OS browser. */
export function isEngclawUrl(raw: string, extraHosts: readonly string[] = []): boolean {
  if (!isAllowedExternalUrl(raw)) return false
  const host = new URL(raw).hostname
  return ENGCLAW_HOSTS.includes(host) || extraHosts.includes(host)
}

/** The login page: HTTPS on exactly the configured auth origin, under /oauth2/. */
export function isEngclawAuthUrl(raw: string, authBase: string): boolean {
  try {
    const u = new URL(raw)
    const base = new URL(authBase)
    return (
      isEngclawUrl(raw, [base.hostname]) &&
      u.origin === base.origin &&
      u.pathname.startsWith('/oauth2/')
    )
  } catch {
    return false
  }
}

/** True for the packaged app origin, or the dev-server origin when one is configured. */
export function isTrustedUrl(raw: string, devUrl?: string): boolean {
  try {
    const u = new URL(raw)
    if (u.origin === APP_ORIGIN || (u.protocol === 'app:' && u.host === 'engclaw')) return true
    return devUrl !== undefined && devUrl !== '' && u.origin === new URL(devUrl).origin
  } catch {
    return false
  }
}

/** Only the microphone and writing text to the clipboard (Copy buttons), and only for our origin. */
export function isPermissionAllowed(
  permission: string,
  requestingUrl: string,
  devUrl?: string,
): boolean {
  return (
    ['media', 'audioCapture', 'clipboard-sanitized-write'].includes(permission) &&
    isTrustedUrl(requestingUrl, devUrl)
  )
}

/** Content-Security-Policy; dev additionally allows the Vite dev server (HMR websocket, react-refresh). */
export function buildCsp(dev: boolean): string {
  const directives: Record<string, string[]> = {
    'default-src': ["'self'"],
    'script-src': dev ? ["'self'", "'unsafe-inline'"] : ["'self'"],
    'style-src': ["'self'", "'unsafe-inline'"],
    'img-src': ["'self'", 'data:', 'blob:'],
    'font-src': ["'self'", 'data:'],
    'media-src': ["'self'", 'blob:'],
    'connect-src': dev ? ["'self'", 'ws://localhost:*', 'http://localhost:*'] : ["'self'"],
    'object-src': ["'none'"],
    'base-uri': ["'none'"],
    'form-action': ["'none'"],
    'frame-ancestors': ["'none'"],
  }
  return Object.entries(directives)
    .map(([k, v]) => `${k} ${v.join(' ')}`)
    .join('; ')
}

const PLAYER_FRAME_HOSTS = new Set(['www.youtube.com', 'www.youtube-nocookie.com'])

/** What the sandboxed player view may navigate to: its own loopback origin and YouTube's embed hosts. */
export function isPlayerFrameUrlAllowed(raw: string, playerOrigin: string): boolean {
  try {
    const u = new URL(raw)
    if (u.origin === playerOrigin) return true
    return u.protocol === 'https:' && PLAYER_FRAME_HOSTS.has(u.hostname)
  } catch {
    return false
  }
}
