import { createServer, type RequestListener, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { challengeOf, randomToken, sameState } from './pkce'
import {
  CALLBACK_PAGE_HEADERS,
  renderCallbackPage,
  type CallbackKind,
  type CallbackText,
} from './callback-page'
import { CALLBACK_PATH, CALLBACK_PORTS, type EngclawCloudConfig } from './config'

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>

export interface Tokens {
  idToken: string
  refreshToken: string
  /** Seconds. */
  expiresIn: number
}

export type LoginFailure =
  | 'CANCELLED'
  | 'TIMEOUT'
  | 'PORT_UNAVAILABLE'
  | 'DENIED'
  | 'NETWORK'
  | 'SERVER'
  /** A new account whose Google address is not let in. */
  | 'PLUS_EMAIL'
  | 'DISPOSABLE_EMAIL'
  /** Cognito's one-time "Already found an entry for username" after linking Google to an email account. */
  | 'RETRY'

export type LoginResult = { ok: true; tokens: Tokens } | { ok: false; code: LoginFailure }

/** An address the pre-sign-up trigger does not let in, told by the trigger's words. */
export function refusedAddressOf(message: string): 'PLUS_EMAIL' | 'DISPOSABLE_EMAIL' | null {
  if (/with a \+ are not supported/i.test(message)) return 'PLUS_EMAIL'
  return /temporary email addresses/i.test(message) ? 'DISPOSABLE_EMAIL' : null
}

export interface LoginOptions {
  config: EngclawCloudConfig
  fetch: FetchLike
  /** Opens the system browser; throws if it cannot. */
  openExternal: (url: string) => Promise<void>
  signal: AbortSignal
  timeoutMs?: number
  ports?: readonly number[]
  /** What the page in the browser says, in the app's language; English when absent. */
  pageText?: () => CallbackText
}

const listen = (server: Server, port: number, host: string): Promise<void> =>
  new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, host, () => {
      server.off('error', reject)
      resolve()
    })
  })

/**
 * Listens on loopback for the browser's redirect. `localhost` may resolve to IPv4 or IPv6, so both
 * are bound; a machine without IPv6 only gets IPv4. Returns null when the port is taken.
 */
async function bind(port: number, handler: RequestListener) {
  const servers: Server[] = []
  const closeAll = (): void => servers.forEach((s) => s.close())
  try {
    const v4 = createServer(handler)
    await listen(v4, port, '127.0.0.1')
    servers.push(v4)
    const v6 = createServer(handler)
    try {
      await listen(v6, port, '::1')
      servers.push(v6)
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'EADDRINUSE') throw err
    }
    return { port: (v4.address() as AddressInfo).port, close: closeAll }
  } catch {
    closeAll()
    return null
  }
}

/** One browser sign-in: PKCE (S256), a random `state`, a fixed-port loopback redirect, no provider hint. */
export async function runLoopbackLogin(opts: LoginOptions): Promise<LoginResult> {
  const { config, signal } = opts
  if (signal.aborted) return { ok: false, code: 'CANCELLED' }
  const state = randomToken()
  const verifier = randomToken(48)

  let settle!: (r: { code: string } | { fail: LoginFailure }) => void
  const outcome = new Promise<{ code: string } | { fail: LoginFailure }>((r) => (settle = r))
  let boundPort = 0
  const hostOk = (host: string | undefined): boolean =>
    host === `localhost:${boundPort}` ||
    host === `127.0.0.1:${boundPort}` ||
    host === `[::1]:${boundPort}`

  let listener: Awaited<ReturnType<typeof bind>> = null
  for (const port of opts.ports ?? CALLBACK_PORTS) {
    boundPort = port
    listener = await bind(port, (req, res) => {
      // DNS rebinding: only our own loopback names.
      if (!hostOk(req.headers.host)) {
        res.writeHead(421).end()
        return
      }
      const url = new URL(req.url ?? '/', `http://localhost:${port}`)
      if (req.method !== 'GET' || url.pathname !== CALLBACK_PATH) {
        res.writeHead(404).end()
        return
      }
      const send = (status: number, kind: CallbackKind): void => {
        res.writeHead(status, CALLBACK_PAGE_HEADERS)
        res.end(renderCallbackPage(kind, opts.pageText?.()))
      }
      const got = url.searchParams.get('state')
      if (got === null || !sameState(got, state)) {
        send(400, 'failed')
        return
      }
      const error = url.searchParams.get('error')
      const code = url.searchParams.get('code')
      if (error !== null) {
        const description = url.searchParams.get('error_description') ?? ''
        send(200, 'notFinished')
        settle({
          fail: /Already found an entry for username/i.test(description)
            ? 'RETRY'
            : (refusedAddressOf(description) ??
              (error === 'access_denied' ? 'CANCELLED' : 'DENIED')),
        })
      } else if (code) {
        send(200, 'signedIn')
        settle({ code })
      } else {
        send(400, 'failed')
      }
    })
    if (listener) break
  }
  if (!listener) return { ok: false, code: 'PORT_UNAVAILABLE' }

  const redirectUri = `http://localhost:${boundPort}${CALLBACK_PATH}`
  const authorize = new URL(`${config.authBase}/oauth2/authorize`)
  authorize.search = new URLSearchParams({
    response_type: 'code',
    client_id: config.clientId,
    redirect_uri: redirectUri,
    scope: 'openid email',
    // The app's own button is "Continue with Google": go straight to Google, not to the hosted page.
    identity_provider: 'Google',
    state,
    code_challenge: challengeOf(verifier),
    code_challenge_method: 'S256',
  }).toString()

  const onAbort = (): void => settle({ fail: 'CANCELLED' })
  signal.addEventListener('abort', onAbort, { once: true })
  const timer = setTimeout(() => settle({ fail: 'TIMEOUT' }), opts.timeoutMs ?? 5 * 60_000)
  try {
    try {
      await opts.openExternal(authorize.toString())
    } catch {
      return { ok: false, code: 'DENIED' }
    }
    const got = await outcome
    if ('fail' in got) return { ok: false, code: got.fail }
    return await exchangeCode(opts, got.code, verifier, redirectUri)
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', onAbort)
    listener.close()
  }
}

export async function postToken(
  fetchFn: FetchLike,
  config: EngclawCloudConfig,
  form: Record<string, string>,
  signal?: AbortSignal,
): Promise<{ status: number; body: Record<string, unknown> } | null> {
  try {
    const res = await fetchFn(`${config.authBase}/oauth2/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: config.clientId, ...form }).toString(),
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(20_000)])
        : AbortSignal.timeout(20_000),
    })
    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>
    return { status: res.status, body }
  } catch {
    return null
  }
}

export function readTokens(body: Record<string, unknown>, fallbackRefresh?: string): Tokens | null {
  const idToken = body['id_token']
  const refreshToken = body['refresh_token'] ?? fallbackRefresh
  const expiresIn = body['expires_in']
  if (typeof idToken !== 'string' || typeof refreshToken !== 'string') return null
  return { idToken, refreshToken, expiresIn: typeof expiresIn === 'number' ? expiresIn : 3600 }
}

async function exchangeCode(
  opts: LoginOptions,
  code: string,
  verifier: string,
  redirectUri: string,
): Promise<LoginResult> {
  const res = await postToken(opts.fetch, opts.config, {
    grant_type: 'authorization_code',
    code,
    code_verifier: verifier,
    redirect_uri: redirectUri,
  })
  if (!res) return { ok: false, code: 'NETWORK' }
  const tokens = res.status === 200 ? readTokens(res.body) : null
  return tokens
    ? { ok: true, tokens }
    : { ok: false, code: res.status >= 500 ? 'SERVER' : 'DENIED' }
}
