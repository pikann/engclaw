import type {
  EngclawEntitlements,
  EngclawErrorCode,
  EngclawFlowResult,
  EngclawResult,
  EngclawStatus,
} from '@engclaw/ipc-contract'
import type { CognitoApi, CognitoResult } from './cognito'
import type { EngclawCloudConfig } from './config'
import {
  postToken,
  readTokens,
  runLoopbackLogin,
  type FetchLike,
  type LoginResult,
  type Tokens,
} from './login-flow'
import type { CallbackText } from './callback-page'
import type { EngclawSessionStore } from './token-store'

export interface ServiceDeps {
  /** Null when this build has no Engclaw cloud address or client id. */
  config: EngclawCloudConfig | null
  store: EngclawSessionStore
  /** The email and password calls; absent in a build without them. */
  cognito?: CognitoApi
  fetch: FetchLike
  openExternal: (url: string) => Promise<void>
  now?: () => number
  login?: typeof runLoopbackLogin
  /** The words of the page the browser shows after sign-in, in the app's language. */
  pageText?: () => CallbackText
  loginTimeoutMs?: number
}

/** Renew this long before the ID token expires. */
const SKEW_MS = 60_000

const claimOf = (idToken: string, claim: 'email' | 'sub'): string | null => {
  try {
    const payload = JSON.parse(
      Buffer.from(idToken.split('.')[1] ?? '', 'base64url').toString('utf8'),
    ) as Record<string, unknown>
    return typeof payload[claim] === 'string' ? (payload[claim] as string) : null
  } catch {
    return null
  }
}

const emailOf = (idToken: string): string | null => {
  try {
    const payload = JSON.parse(
      Buffer.from(idToken.split('.')[1] ?? '', 'base64url').toString('utf8'),
    ) as {
      email?: unknown
    }
    return typeof payload.email === 'string' ? payload.email : null
  } catch {
    return null
  }
}

/**
 * The signed-in Engclaw account. Tokens live here in the main process only: the ID token in memory,
 * the refresh token encrypted on disk. Callers outside get status and entitlements, or (main only)
 * `getIdToken()` for the API.
 */
export class EngclawAccountService {
  private idToken: { value: string; expiresAt: number } | null = null
  private email: string | null
  private entitlements: EngclawEntitlements | null = null
  private signing: AbortController | null = null
  private readonly ended = new Set<() => void>()
  /** Bumped by sign-out and delete-all: token work that started before it must not store its result. */
  private generation = 0
  private refreshing: Promise<boolean | 'network'> | null = null
  private readonly now: () => number

  constructor(private readonly deps: ServiceDeps) {
    this.now = deps.now ?? Date.now
    this.email = deps.store.load()?.email ?? null
  }

  status(): EngclawStatus {
    const signedIn = this.deps.store.load() !== null
    return {
      state: this.signing ? 'signing-in' : signedIn ? 'signed-in' : 'signed-out',
      configured: this.deps.config !== null,
      secureStorage: this.deps.store.secureStorage,
      email: signedIn ? this.email : null,
      entitlements: signedIn ? this.entitlements : null,
    }
  }

  private fail(code: EngclawErrorCode): EngclawResult {
    return { ok: false, code, status: this.status() }
  }

  async signIn(): Promise<EngclawResult> {
    const { config } = this.deps
    if (!config) return this.fail('NOT_CONFIGURED')
    if (!this.deps.store.secureStorage) return this.fail('SECURE_STORAGE_UNAVAILABLE')
    if (this.signing) return this.fail('BUSY')
    const ctl = new AbortController()
    this.signing = ctl
    const gen = this.generation
    // The flow is over once a failure is reported, so the status it carries must not say it is running.
    const fail = (code: EngclawErrorCode): EngclawResult => {
      this.signing = null
      return this.fail(code)
    }
    try {
      const run = this.deps.login ?? runLoopbackLogin
      const attempt = (): Promise<LoginResult> =>
        run({
          config,
          fetch: this.deps.fetch,
          openExternal: this.deps.openExternal,
          signal: ctl.signal,
          timeoutMs: this.deps.loginTimeoutMs,
          pageText: this.deps.pageText,
        })
      let result = await attempt()
      // First Google sign-in on an existing email account fails once; starting again works.
      if (!result.ok && result.code === 'RETRY') result = await attempt()
      if (!result.ok) return fail(result.code === 'RETRY' ? 'DENIED' : result.code)
      // Signed out (or all data deleted) while the browser flow finished: the person's last word stands.
      if (gen !== this.generation) return fail('CANCELLED')
      try {
        this.adopt(result.tokens)
      } catch {
        return fail('SECURE_STORAGE_UNAVAILABLE')
      }
    } finally {
      this.signing = null
    }
    await this.loadEntitlements()
    return { ok: true, status: this.status() }
  }

  private flowFail(code: EngclawErrorCode): EngclawFlowResult {
    return { ok: false, code, status: this.status() }
  }

  /** Runs one account-form step; `then` says what the form does after a success. */
  private async step(
    run: (c: CognitoApi) => Promise<CognitoResult<null>>,
    next: 'confirm' | 'reset',
  ): Promise<EngclawFlowResult> {
    const { config, cognito } = this.deps
    if (!config || !cognito) return this.flowFail('NOT_CONFIGURED')
    const res = await run(cognito)
    return res.ok ? { ok: true, next, status: this.status() } : this.flowFail(res.code)
  }

  async signInPassword(email: string, password: string): Promise<EngclawFlowResult> {
    const { config, cognito } = this.deps
    if (!config || !cognito) return this.flowFail('NOT_CONFIGURED')
    if (!this.deps.store.secureStorage) return this.flowFail('SECURE_STORAGE_UNAVAILABLE')
    if (this.signing) return this.flowFail('BUSY')
    const res = await cognito.signInWithPassword(email, password)
    if (!res.ok) return this.flowFail(res.code)
    try {
      this.adopt(res.value)
    } catch {
      return this.flowFail('SECURE_STORAGE_UNAVAILABLE')
    }
    await this.loadEntitlements()
    return { ok: true, next: 'signed-in', status: this.status() }
  }

  signUp(email: string, password: string): Promise<EngclawFlowResult> {
    if (!this.deps.store.secureStorage)
      return Promise.resolve(this.flowFail('SECURE_STORAGE_UNAVAILABLE'))
    return this.step((c) => c.signUp(email, password), 'confirm')
  }

  resendCode(email: string): Promise<EngclawFlowResult> {
    return this.step((c) => c.resendCode(email), 'confirm')
  }

  forgotPassword(email: string): Promise<EngclawFlowResult> {
    return this.step((c) => c.forgotPassword(email), 'reset')
  }

  /** Confirms the address, then signs in; if only the sign-in fails the form falls back to its sign-in step. */
  async confirmSignUp(email: string, code: string, password: string): Promise<EngclawFlowResult> {
    const confirmed = await this.step((c) => c.confirmSignUp(email, code), 'confirm')
    if (!confirmed.ok) return confirmed
    const signedIn = await this.signInPassword(email, password)
    return signedIn.ok ? signedIn : { ok: true, next: 'sign-in', status: this.status() }
  }

  async resetPassword(email: string, code: string, password: string): Promise<EngclawFlowResult> {
    const reset = await this.step((c) => c.resetPassword(email, code, password), 'reset')
    if (!reset.ok) return reset
    const signedIn = await this.signInPassword(email, password)
    return signedIn.ok ? signedIn : { ok: true, next: 'sign-in', status: this.status() }
  }

  cancelSignIn(): EngclawStatus {
    this.signing?.abort()
    return this.status()
  }

  async signOut(): Promise<EngclawStatus> {
    this.cancelSignIn()
    // A renewal in flight rotates the refresh token: wait for it so the revocation names the current one.
    await this.refreshing?.catch(() => undefined)
    const stored = this.deps.store.load()
    this.clear()
    // Best effort: the local sign-out stands even when the server cannot be reached.
    if (stored && this.deps.config) {
      void this.deps
        .fetch(`${this.deps.config.authBase}/oauth2/revoke`, {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            token: stored.refreshToken,
            client_id: this.deps.config.clientId,
          }).toString(),
          signal: AbortSignal.timeout(10_000),
        })
        .catch(() => undefined)
    }
    return this.status()
  }

  /** "Delete all data": forget the session without telling the server. */
  clear(): void {
    // Whatever token work is in flight must not bring the session back.
    this.generation++
    this.signing?.abort()
    this.forget()
  }

  /** Called when the session ends: sign-out, delete-all, or a refresh token that was refused. */
  onSessionEnd(fn: () => void): void {
    this.ended.add(fn)
  }

  /** The account's id (the `sub` of its ID token), while signed in; what the cloud copy belongs to. */
  accountId(): string | null {
    return this.idToken ? claimOf(this.idToken.value, 'sub') : null
  }

  /** What the sync client needs: where the API is and how to authenticate; null while signed out. */
  cloudApi(): {
    apiBase: string
    token: () => Promise<string | null>
    renew: () => Promise<string | null>
  } | null {
    const ai = this.aiProvider()
    const { config } = this.deps
    if (!ai || !config) return null
    return {
      apiBase: config.apiBase,
      // A renewal that failed on the network is not a refused sign-in: it throws, and the client reports NETWORK.
      token: async () => {
        const token = await ai.auth()
        if (token === null && this.deps.store.load() !== null) throw new Error('network')
        return token
      },
      renew: () => ai.refresh(),
    }
  }

  private forget(): void {
    for (const fn of this.ended) fn()
    this.idToken = null
    this.email = null
    this.entitlements = null
    this.deps.store.clear()
  }

  async refresh(): Promise<EngclawResult> {
    if (!this.deps.config) return this.fail('NOT_CONFIGURED')
    if (!this.deps.store.load()) return this.fail('SESSION_EXPIRED')
    const renewed = await this.renew(true)
    if (renewed === 'network') return this.fail('NETWORK')
    if (!renewed) return this.fail('SESSION_EXPIRED')
    await this.loadEntitlements()
    return { ok: true, status: this.status() }
  }

  /** Where the AI gateway is and how to authenticate, only while signed in. */
  aiProvider(): {
    baseUrl: string
    auth: () => Promise<string | null>
    refresh: () => Promise<string | null>
  } | null {
    const { config } = this.deps
    if (!config || this.deps.store.load() === null) return null
    return {
      baseUrl: `${config.apiBase}/ai`,
      auth: () => this.getIdToken(),
      refresh: async () => {
        const renewed = await this.renew(true)
        // A failed renewal request is not an expired sign-in: let the caller report a network error.
        if (renewed === 'network') throw new Error('network')
        return renewed ? (this.idToken?.value ?? null) : null
      },
    }
  }

  /** For the API client in main: a valid ID token, renewed when near expiry; null when signed out or the session ended. */
  async getIdToken(): Promise<string | null> {
    if (this.idToken && this.idToken.expiresAt - SKEW_MS > this.now()) return this.idToken.value
    return (await this.renew(false)) === true ? (this.idToken?.value ?? null) : null
  }

  private adopt(tokens: Tokens): void {
    const email = emailOf(tokens.idToken) ?? this.email
    this.deps.store.save({ refreshToken: tokens.refreshToken, email })
    this.email = email
    this.idToken = { value: tokens.idToken, expiresAt: this.now() + tokens.expiresIn * 1000 }
  }

  /**
   * One renewal at a time: refresh tokens rotate, so two parallel renewals would make the second
   * use a token the first already replaced and end the session.
   */
  private renew(force: boolean): Promise<boolean | 'network'> {
    if (!force && this.idToken && this.idToken.expiresAt - SKEW_MS > this.now())
      return Promise.resolve(true)
    this.refreshing ??= this.doRenew().finally(() => (this.refreshing = null))
    return this.refreshing
  }

  private async doRenew(): Promise<boolean | 'network'> {
    const { config, store } = this.deps
    const stored = store.load()
    if (!config || !stored) return false
    const gen = this.generation
    const res = await postToken(this.deps.fetch, config, {
      grant_type: 'refresh_token',
      refresh_token: stored.refreshToken,
    })
    if (!res) return 'network'
    if (res.status >= 500) return 'network'
    if (gen !== this.generation) return false
    const tokens = res.status === 200 ? readTokens(res.body, stored.refreshToken) : null
    if (!tokens) {
      // Refused (expired after 90 days, revoked, rotated away): the person must sign in again.
      this.forget()
      return false
    }
    try {
      this.adopt(tokens)
    } catch {
      this.forget()
      return false
    }
    return true
  }

  private async loadEntitlements(): Promise<void> {
    const { config } = this.deps
    const token = await this.getIdToken()
    if (!config || !token) return
    try {
      const res = await this.deps.fetch(`${config.apiBase}/me/entitlements`, {
        headers: { authorization: token },
        signal: AbortSignal.timeout(15_000),
      })
      if (res.status === 401) {
        // The ID token was refused: renew once and let the next call use it.
        this.idToken = null
        return
      }
      if (!res.ok) return
      const parsed = (await res.json()) as unknown
      const safe = zEntitlements(parsed)
      if (safe) this.entitlements = safe
    } catch {
      // Keep the last known entitlements; the next refresh tries again.
    }
  }
}

function zEntitlements(raw: unknown): EngclawEntitlements | null {
  if (typeof raw !== 'object' || raw === null) return null
  const o = raw as Record<string, unknown>
  if (typeof o['planId'] !== 'string' || typeof o['status'] !== 'string') return null
  const entitlements =
    typeof o['entitlements'] === 'object' && o['entitlements'] !== null ? o['entitlements'] : {}
  const subscription =
    typeof o['subscription'] === 'object' && o['subscription'] !== null
      ? o['subscription']
      : undefined
  const offers = Array.isArray(o['offers'])
    ? o['offers'].filter((v): v is Record<string, unknown> => typeof v === 'object' && v !== null)
    : undefined
  return {
    planId: o['planId'],
    status: o['status'],
    entitlements: entitlements as Record<string, unknown>,
    ...(subscription ? { subscription: subscription as Record<string, unknown> } : {}),
    ...(offers ? { offers } : {}),
  }
}
