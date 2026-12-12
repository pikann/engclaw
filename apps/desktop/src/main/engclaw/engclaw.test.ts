import { existsSync, mkdtempSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import type { Cipher } from '../llm/config-store'
import { challengeOf } from './pkce'
import { loadCloudConfig, type EngclawCloudConfig } from './config'
import { runLoopbackLogin, type FetchLike } from './login-flow'
import { EngclawAccountService } from './service'
import { EngclawSessionStore } from './token-store'

const config: EngclawCloudConfig = {
  authBase: 'https://auth.test.engclaw.org',
  apiBase: 'https://api.test.engclaw.org/v1',
  clientId: 'abcdefghij1234567890',
  userPoolId: 'ap-southeast-1_AbCdEf123',
}
const cipher = (available = true): Cipher => ({
  available: () => available,
  encrypt: (p) => Buffer.from(p, 'utf8').reverse(),
  decrypt: (b) => Buffer.from(b).reverse().toString('utf8'),
})
const jwt = (claims: object): string =>
  `h.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.s`
const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const freePorts = async (n: number): Promise<number[]> => {
  const out: number[] = []
  const servers = []
  for (let i = 0; i < n; i++) {
    const s = createServer()
    await new Promise<void>((r) => s.listen(0, '127.0.0.1', r))
    out.push((s.address() as { port: number }).port)
    servers.push(s)
  }
  await Promise.all(servers.map((s) => new Promise((r) => s.close(r))))
  return out
}

/** Plays the browser: reads the authorize URL, then calls back on the loopback port. */
function browser(
  callback: (authorize: URL) => string | null,
  seen: { authorize?: URL } = {},
): (url: string) => Promise<void> {
  return async (raw) => {
    const authorize = new URL(raw)
    seen.authorize = authorize
    const target = callback(authorize)
    if (target) setTimeout(() => void fetch(target).catch(() => undefined), 10)
  }
}
const redirectWith = (a: URL, extra: Record<string, string>): string => {
  const u = new URL(a.searchParams.get('redirect_uri')!)
  const params: Record<string, string> = { state: a.searchParams.get('state')!, ...extra }
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v)
  return u.toString()
}

const tokenFetch =
  (calls: URLSearchParams[] = []): FetchLike =>
  (_url, init) => {
    calls.push(new URLSearchParams(String(init.body)))
    return Promise.resolve(
      json(200, {
        id_token: jwt({ email: 'a@b.co' }),
        refresh_token: 'refresh-1',
        expires_in: 3600,
      }),
    )
  }

describe('loadCloudConfig', () => {
  it('needs a client id, a user pool id and https addresses', () => {
    const env = {
      ENGCLAW_CLIENT_ID: 'abcdefghij1234567890',
      ENGCLAW_USER_POOL_ID: 'ap-southeast-1_AbCdEf123',
    }
    expect(loadCloudConfig({})).toBeNull()
    expect(loadCloudConfig({ ENGCLAW_CLIENT_ID: env.ENGCLAW_CLIENT_ID })).toBeNull()
    expect(loadCloudConfig({ ...env, ENGCLAW_USER_POOL_ID: 'nope' })).toBeNull()
    expect(loadCloudConfig(env)).toEqual({
      authBase: 'https://auth.engclaw.org',
      apiBase: 'https://api.engclaw.org/v1',
      clientId: 'abcdefghij1234567890',
      userPoolId: 'ap-southeast-1_AbCdEf123',
    })
    expect(loadCloudConfig({ ...env, ENGCLAW_AUTH_BASE: 'http://evil.test' })).toBeNull()
  })

  it('uses the values the build baked in, and lets the environment override them', () => {
    vi.stubGlobal('__ENGCLAW_CLOUD__', {
      clientId: 'bakedclientid1234567',
      userPoolId: 'ap-southeast-1_Baked1',
    })
    try {
      expect(loadCloudConfig({})).toMatchObject({
        clientId: 'bakedclientid1234567',
        userPoolId: 'ap-southeast-1_Baked1',
      })
      expect(loadCloudConfig({ ENGCLAW_CLIENT_ID: 'envclientid123456789' })?.clientId).toBe(
        'envclientid123456789',
      )
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

describe('runLoopbackLogin', () => {
  it('sends PKCE S256 and state, no provider hint, and exchanges the code with the verifier', async () => {
    const [p1] = await freePorts(1)
    const seen: { authorize?: URL } = {}
    const calls: URLSearchParams[] = []
    const res = await runLoopbackLogin({
      config,
      fetch: tokenFetch(calls),
      signal: new AbortController().signal,
      ports: [p1!],
      openExternal: browser((a) => redirectWith(a, { code: 'the-code' }), seen),
    })
    expect(res).toMatchObject({ ok: true, tokens: { refreshToken: 'refresh-1' } })
    const a = seen.authorize!
    expect(a.origin).toBe(config.authBase)
    expect(a.searchParams.get('code_challenge_method')).toBe('S256')
    expect(a.searchParams.get('identity_provider')).toBe('Google')
    expect(a.searchParams.get('redirect_uri')).toBe(`http://localhost:${p1}/auth/callback`)
    expect(calls[0]!.get('code')).toBe('the-code')
    expect(calls[0]!.get('grant_type')).toBe('authorization_code')
    expect(challengeOf(calls[0]!.get('code_verifier')!)).toBe(a.searchParams.get('code_challenge'))
  })

  it('ignores a callback with the wrong state and keeps waiting', async () => {
    const [p1] = await freePorts(1)
    let wrongStatus = 0
    const res = await runLoopbackLogin({
      config,
      fetch: tokenFetch(),
      signal: new AbortController().signal,
      ports: [p1!],
      openExternal: async (raw) => {
        const a = new URL(raw)
        const bad = new URL(a.searchParams.get('redirect_uri')!)
        bad.searchParams.set('state', 'forged')
        bad.searchParams.set('code', 'x')
        void fetch(bad).then((r) => (wrongStatus = r.status))
        setTimeout(() => void fetch(redirectWith(a, { code: 'real' })), 50)
      },
    })
    expect(wrongStatus).toBe(400)
    expect(res.ok).toBe(true)
  })

  it('maps denial, cancel at the page, and the one-time Google linking error', async () => {
    const run = async (extra: Record<string, string>) => {
      const [p1] = await freePorts(1)
      return runLoopbackLogin({
        config,
        fetch: tokenFetch(),
        signal: new AbortController().signal,
        ports: [p1!],
        openExternal: browser((a) => redirectWith(a, extra)),
      })
    }
    expect(await run({ error: 'access_denied' })).toEqual({ ok: false, code: 'CANCELLED' })
    expect(await run({ error: 'server_error' })).toEqual({ ok: false, code: 'DENIED' })
    expect(
      await run({
        error: 'invalid_request',
        error_description: 'Already found an entry for username google_1',
      }),
    ).toEqual({ ok: false, code: 'RETRY' })
    expect(
      await run({
        error: 'invalid_request',
        error_description:
          'PreSignUp failed with error temporary email addresses are not supported, use a permanent one.',
      }),
    ).toEqual({ ok: false, code: 'DISPOSABLE_EMAIL' })
  })

  it('times out and can be cancelled', async () => {
    const [p1] = await freePorts(1)
    const none = (): Promise<void> => Promise.resolve()
    expect(
      await runLoopbackLogin({
        config,
        fetch: tokenFetch(),
        signal: new AbortController().signal,
        ports: [p1!],
        timeoutMs: 30,
        openExternal: none,
      }),
    ).toEqual({ ok: false, code: 'TIMEOUT' })
    const ctl = new AbortController()
    const pending = runLoopbackLogin({
      config,
      fetch: tokenFetch(),
      signal: ctl.signal,
      ports: [p1!],
      openExternal: none,
    })
    setTimeout(() => ctl.abort(), 20)
    expect(await pending).toEqual({ ok: false, code: 'CANCELLED' })
  })

  it('uses the next free port and fails when every port is busy', async () => {
    const [p1, p2] = await freePorts(2)
    const blocker = createServer()
    await new Promise<void>((r) => blocker.listen(p1!, '127.0.0.1', r))
    const seen: { authorize?: URL } = {}
    const ok = await runLoopbackLogin({
      config,
      fetch: tokenFetch(),
      signal: new AbortController().signal,
      ports: [p1!, p2!],
      openExternal: browser((a) => redirectWith(a, { code: 'c' }), seen),
    })
    expect(ok.ok).toBe(true)
    expect(seen.authorize!.searchParams.get('redirect_uri')).toContain(`:${p2}/`)
    const busy = await runLoopbackLogin({
      config,
      fetch: tokenFetch(),
      signal: new AbortController().signal,
      ports: [p1!],
      openExternal: () => Promise.resolve(),
    })
    expect(busy).toEqual({ ok: false, code: 'PORT_UNAVAILABLE' })
    await new Promise((r) => blocker.close(r))
  })

  it('refuses a callback whose Host is not loopback', async () => {
    const [p1] = await freePorts(1)
    let status = 0
    await runLoopbackLogin({
      config,
      fetch: tokenFetch(),
      signal: new AbortController().signal,
      ports: [p1!],
      timeoutMs: 400,
      openExternal: async () => {
        const { request } = await import('node:http')
        request(
          { host: '127.0.0.1', port: p1, path: '/auth/callback', headers: { host: 'evil.test' } },
          (r) => {
            status = r.statusCode ?? 0
          },
        ).end()
      },
    })
    expect(status).toBe(421)
  })
})

describe('EngclawSessionStore', () => {
  const file = (): string => join(mkdtempSync(join(tmpdir(), 'engclaw-')), 'engclaw-session.json')
  it('keeps the refresh token encrypted on disk', () => {
    const f = file()
    new EngclawSessionStore(f, cipher()).save({ refreshToken: 'super-secret', email: 'a@b.co' })
    expect(readFileSync(f, 'utf8')).not.toMatch(/super-secret|a@b\.co/)
    expect(new EngclawSessionStore(f, cipher()).load()).toEqual({
      refreshToken: 'super-secret',
      email: 'a@b.co',
    })
  })
  it('refuses to save when the OS cannot encrypt, and clear removes the file', () => {
    const f = file()
    expect(() =>
      new EngclawSessionStore(f, cipher(false)).save({ refreshToken: 't', email: null }),
    ).toThrow()
    expect(existsSync(f)).toBe(false)
    const s = new EngclawSessionStore(f, cipher())
    s.save({ refreshToken: 't', email: null })
    s.clear()
    expect(existsSync(f)).toBe(false)
  })
})

describe('EngclawAccountService', () => {
  const entitlements = {
    planId: 'free',
    status: 'free',
    entitlements: { ai: { type: 'metered', limit: 10, used: 1, remaining: 9, resetsAt: 'x' } },
  }
  function setup(
    opts: {
      available?: boolean
      fetch?: FetchLike
      now?: () => number
      cfg?: EngclawCloudConfig | null
    } = {},
  ) {
    const f = join(mkdtempSync(join(tmpdir(), 'engclaw-')), 'engclaw-session.json')
    const store = new EngclawSessionStore(f, cipher(opts.available ?? true))
    const calls: { url: string; init: RequestInit }[] = []
    const fetchFn: FetchLike =
      opts.fetch ??
      ((url, init) => {
        calls.push({ url, init })
        if (url.endsWith('/oauth2/token')) {
          const grant = new URLSearchParams(String(init.body)).get('grant_type')
          return Promise.resolve(
            json(200, {
              id_token: jwt({ email: 'a@b.co' }),
              ...(grant === 'refresh_token'
                ? { refresh_token: `rot-${calls.length}` }
                : { refresh_token: 'refresh-1' }),
              expires_in: 3600,
            }),
          )
        }
        if (url.endsWith('/me/entitlements')) return Promise.resolve(json(200, entitlements))
        return Promise.resolve(new Response(null, { status: 200 }))
      })
    const service = new EngclawAccountService({
      config: opts.cfg === undefined ? config : opts.cfg,
      store,
      fetch: fetchFn,
      now: opts.now,
      openExternal: async () => undefined,
      login: async () => ({
        ok: true,
        tokens: { idToken: jwt({ email: 'a@b.co' }), refreshToken: 'refresh-1', expiresIn: 3600 },
      }),
    })
    return { f, store, service, calls }
  }

  it('signs in, stores the token encrypted, and exposes status and entitlements without tokens', async () => {
    const { service, f } = setup()
    const res = await service.signIn()
    expect(res).toMatchObject({
      ok: true,
      status: { state: 'signed-in', email: 'a@b.co', entitlements: { planId: 'free' } },
    })
    expect(JSON.stringify(res)).not.toMatch(/refresh-1|"h\./)
    expect(readFileSync(f, 'utf8')).not.toContain('refresh-1')
  })

  it('refuses without a config or secure storage, and while one sign-in runs', async () => {
    expect(await setup({ cfg: null }).service.signIn()).toMatchObject({
      ok: false,
      code: 'NOT_CONFIGURED',
    })
    expect(await setup({ available: false }).service.signIn()).toMatchObject({
      ok: false,
      code: 'SECURE_STORAGE_UNAVAILABLE',
    })
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    const { service } = setup()
    const slow = new EngclawAccountService({
      config,
      store: new EngclawSessionStore(
        join(mkdtempSync(join(tmpdir(), 'engclaw-')), 's.json'),
        cipher(),
      ),
      fetch: () => Promise.resolve(json(200, entitlements)),
      openExternal: async () => undefined,
      login: async () => {
        await gate
        return { ok: false, code: 'CANCELLED' }
      },
    })
    const first = slow.signIn()
    expect(slow.status().state).toBe('signing-in')
    expect(await slow.signIn()).toMatchObject({ ok: false, code: 'BUSY' })
    release()
    // The failure reports the flow as over, not still running.
    expect(await first).toMatchObject({
      ok: false,
      code: 'CANCELLED',
      status: { state: 'signed-out' },
    })
    expect(service.status().state).toBe('signed-out')
  })

  it('tries once more on the Google linking error', async () => {
    const login = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, code: 'RETRY' })
      .mockResolvedValueOnce({
        ok: true,
        tokens: { idToken: jwt({ email: 'a@b.co' }), refreshToken: 'r', expiresIn: 3600 },
      })
    const store = new EngclawSessionStore(
      join(mkdtempSync(join(tmpdir(), 'engclaw-')), 's.json'),
      cipher(),
    )
    const s = new EngclawAccountService({
      config,
      store,
      fetch: () => Promise.resolve(json(200, entitlements)),
      openExternal: async () => undefined,
      login,
    })
    expect((await s.signIn()).ok).toBe(true)
    expect(login).toHaveBeenCalledTimes(2)
  })

  it('shares one renewal between parallel callers and stores the rotated token', async () => {
    let t = 0
    const { service, calls, store } = setup({ now: () => t })
    await service.signIn()
    t = 3_600_000
    const [a, b] = await Promise.all([service.getIdToken(), service.getIdToken()])
    expect(a).toBe(b)
    expect(
      calls.filter(
        (c) => c.url.endsWith('/oauth2/token') && String(c.init.body).includes('refresh_token'),
      ),
    ).toHaveLength(1)
    expect(store.load()?.refreshToken).toMatch(/^rot-/)
  })

  it('offers the AI gateway only while signed in, with a token and a way to renew it', async () => {
    const { service, calls } = setup()
    expect(service.aiProvider()).toBeNull()
    await service.signIn()
    const ai = service.aiProvider()
    expect(ai?.baseUrl).toBe('https://api.test.engclaw.org/v1/ai')
    expect(await ai?.auth()).toMatch(/^h\./)
    const before = calls.filter((c) => String(c.init.body).includes('refresh_token')).length
    // A renewal on demand, even though the token has not expired.
    expect(await ai?.refresh()).toMatch(/^h\./)
    expect(calls.filter((c) => String(c.init.body).includes('refresh_token'))).toHaveLength(
      before + 1,
    )
    await service.signOut()
    expect(service.aiProvider()).toBeNull()
  })

  it('ends the session when the refresh token is refused, but keeps it on a network error', async () => {
    let mode: 'ok' | 'refused' | 'down' = 'ok'
    const fetchFn: FetchLike = (url) => {
      if (url.endsWith('/oauth2/token')) {
        if (mode === 'down') return Promise.reject(new Error('offline'))
        if (mode === 'refused') return Promise.resolve(json(400, { error: 'invalid_grant' }))
      }
      if (url.endsWith('/me/entitlements')) return Promise.resolve(json(200, entitlements))
      return Promise.resolve(
        json(200, { id_token: jwt({ email: 'a@b.co' }), refresh_token: 'r', expires_in: 3600 }),
      )
    }
    const { service, store } = setup({ fetch: fetchFn })
    await service.signIn()
    mode = 'down'
    expect(await service.refresh()).toMatchObject({
      ok: false,
      code: 'NETWORK',
      status: { state: 'signed-in' },
    })
    mode = 'refused'
    expect(await service.refresh()).toMatchObject({
      ok: false,
      code: 'SESSION_EXPIRED',
      status: { state: 'signed-out' },
    })
    expect(store.load()).toBeNull()
  })

  it('a renewal or sign-in that finishes after sign-out does not bring the session back', async () => {
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    let hold = false
    const fetchFn: FetchLike = async (url) => {
      if (url.endsWith('/oauth2/token')) {
        if (hold) await gate
        return json(200, {
          id_token: jwt({ email: 'a@b.co' }),
          refresh_token: 'late',
          expires_in: 3600,
        })
      }
      if (url.endsWith('/me/entitlements')) return json(200, entitlements)
      return new Response(null, { status: 200 })
    }
    const { service, store } = setup({ fetch: fetchFn })
    await service.signIn()
    hold = true
    const renewing = service.refresh()
    const out = service.signOut()
    release()
    await out
    await renewing
    expect(service.status().state).toBe('signed-out')
    expect(store.load()).toBeNull()
  })

  it('reports a network failure on a forced renewal as such, not as an expired sign-in', async () => {
    let down = false
    const fetchFn: FetchLike = (url) => {
      if (url.endsWith('/oauth2/token') && down) return Promise.reject(new Error('offline'))
      if (url.endsWith('/me/entitlements')) return Promise.resolve(json(200, entitlements))
      return Promise.resolve(
        json(200, { id_token: jwt({ email: 'a@b.co' }), refresh_token: 'r', expires_in: 3600 }),
      )
    }
    const { service } = setup({ fetch: fetchFn })
    await service.signIn()
    down = true
    await expect(service.aiProvider()?.refresh()).rejects.toThrow('network')
    expect(service.status().state).toBe('signed-in')
  })

  it('tells the sync engine the account, the API and when the session ends', async () => {
    const { service } = setup()
    expect(service.cloudApi()).toBeNull()
    expect(service.accountId()).toBeNull()
    let ended = 0
    service.onSessionEnd(() => ended++)
    await service.signIn()
    expect(service.cloudApi()?.apiBase).toBe('https://api.test.engclaw.org/v1')
    expect(await service.cloudApi()?.token()).toMatch(/^h\./)
    await service.signOut()
    expect(ended).toBe(1)
    expect(service.cloudApi()).toBeNull()
  })

  it('sign-out and clear remove the stored token', async () => {
    const { service, f } = setup()
    await service.signIn()
    expect(existsSync(f)).toBe(true)
    expect(await service.signOut()).toMatchObject({
      state: 'signed-out',
      email: null,
      entitlements: null,
    })
    expect(existsSync(f)).toBe(false)
    await service.signIn()
    service.clear()
    expect(existsSync(f)).toBe(false)
  })
})
