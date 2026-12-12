import { existsSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { Cipher } from '../llm/config-store'
import { CognitoClient, errorCodeOf, type CognitoApi, type CognitoResult } from './cognito'
import type { EngclawCloudConfig } from './config'
import type { FetchLike, Tokens } from './login-flow'
import { EngclawAccountService } from './service'
import {
  G,
  K,
  N,
  claimSignature,
  hashHex,
  modPow,
  mod,
  padHex,
  sha256,
  srpSignature,
  srpStart,
  srpTimestamp,
  toBig,
} from './srp'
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
const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status })
const jwt = (claims: object): string =>
  `h.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.s`

describe('SRP', () => {
  it('agrees with an independent server-side derivation of the shared secret', () => {
    const password = 'Correct-horse-1!'
    const salt = 'a1b2c3d4e5f60718293a4b5c6d7e8f90'
    const poolName = 'AbCdEf123'
    const user = 'user-id-1'
    // Server: verifier v = g^x, B = k*v + g^b, S = (A * v^u)^b.
    const x = toBig(
      hashHex(padHex(salt) + sha256(`${poolName}${user}:${password}`).toString('hex')),
    )
    const v = modPow(G, x, N)
    const b = 0x1234567890abcdef1234567890abcdefn
    const B = mod(K * v + modPow(G, b, N), N)
    const start = srpStart()
    const A = modPow(G, start.a, N)
    const u = toBig(hashHex(padHex(A) + padHex(B)))
    const serverS = modPow(mod(A * modPow(v, u, N), N), b, N)
    const challenge = {
      poolName,
      userIdForSrp: user,
      password,
      srpB: B.toString(16),
      salt,
      secretBlock: Buffer.from('secret-block').toString('base64'),
      timestamp: 'Wed Dec 9 07:45:00 UTC 2026',
    }
    expect(srpSignature(start, challenge)).toBe(claimSignature(u, serverS, challenge))
    expect(srpSignature(start, { ...challenge, password: 'wrong' })).not.toBe(
      claimSignature(u, serverS, challenge),
    )
  })

  it('refuses a server value B that is zero modulo N', () => {
    const c = {
      poolName: 'p',
      userIdForSrp: 'u',
      password: 'x',
      srpB: N.toString(16),
      salt: 'ab',
      secretBlock: '',
      timestamp: 't',
    }
    expect(srpSignature(srpStart(), c)).toBeNull()
  })

  it('pads hex like Cognito and formats its timestamp', () => {
    expect(padHex(0xfn)).toBe('0f')
    expect(padHex(0x8fn)).toBe('008f')
    expect(padHex(0x7fn)).toBe('7f')
    expect(srpTimestamp(new Date(Date.UTC(2026, 11, 9, 7, 5, 3)))).toBe(
      'Wed Dec 9 07:05:03 UTC 2026',
    )
  })
})

describe('errorCodeOf', () => {
  it.each([
    ['UsernameExistsException', '', 'ACCOUNT_EXISTS'],
    ['UserNotConfirmedException', '', 'UNCONFIRMED'],
    ['InvalidPasswordException', '', 'WEAK_PASSWORD'],
    ['CodeMismatchException', '', 'CODE_WRONG'],
    ['ExpiredCodeException', '', 'CODE_EXPIRED'],
    ['LimitExceededException', '', 'TOO_MANY'],
    ['NotAuthorizedException', 'Password attempts exceeded', 'TOO_MANY'],
    ['NotAuthorizedException', 'Incorrect username or password.', 'BAD_CREDENTIALS'],
    [
      'com.amazonaws#UserLambdaValidationException',
      'an account with this email already exists, continue with Google',
      'USE_GOOGLE',
    ],
    [
      'UserLambdaValidationException',
      'PreSignUp failed with error email addresses with a + are not supported, use your address without it.',
      'PLUS_EMAIL',
    ],
    [
      'UserLambdaValidationException',
      'PreSignUp failed with error temporary email addresses are not supported, use a permanent one.',
      'DISPOSABLE_EMAIL',
    ],
    ['UserLambdaValidationException', 'something else', 'DENIED'],
    ['InvalidParameterException', '', 'INVALID_INPUT'],
    ['SomethingNew', '', 'SERVER'],
  ])('%s %s -> %s', (type, message, code) => expect(errorCodeOf(type, message)).toBe(code))
})

describe('CognitoClient', () => {
  it('signs in with SRP and never sends the password', async () => {
    const bodies: string[] = []
    const targets: string[] = []
    const password = 'Hunter2-secret!'
    const fetchFn: FetchLike = (_url, init) => {
      bodies.push(String(init.body))
      const target = String((init.headers as Record<string, string>)['x-amz-target'])
      targets.push(target)
      if (target.endsWith('.InitiateAuth')) {
        return Promise.resolve(
          json(200, {
            ChallengeName: 'PASSWORD_VERIFIER',
            ChallengeParameters: {
              USER_ID_FOR_SRP: 'uid-1',
              SALT: 'abcdef0123456789',
              SRP_B: 'ff'.repeat(100),
              SECRET_BLOCK: Buffer.from('blk').toString('base64'),
            },
          }),
        )
      }
      return Promise.resolve(
        json(200, {
          AuthenticationResult: {
            IdToken: jwt({ email: 'a@b.co' }),
            RefreshToken: 'rt',
            ExpiresIn: 3600,
          },
        }),
      )
    }
    const res = await new CognitoClient(config, fetchFn).signInWithPassword('a@b.co', password)
    expect(res).toMatchObject({ ok: true, value: { refreshToken: 'rt', expiresIn: 3600 } })
    expect(targets.map((t) => t.split('.').pop())).toEqual([
      'InitiateAuth',
      'RespondToAuthChallenge',
    ])
    expect(JSON.parse(bodies[0]!)).toMatchObject({
      ClientId: config.clientId,
      AuthFlow: 'USER_SRP_AUTH',
    })
    expect(bodies.join('')).not.toContain(password)
    expect(JSON.parse(bodies[1]!).ChallengeResponses).toMatchObject({ USERNAME: 'uid-1' })
  })

  it('maps service errors, server failures and being offline', async () => {
    const reply = (status: number, body: unknown): CognitoClient =>
      new CognitoClient(config, () => Promise.resolve(json(status, body)))
    expect(
      await reply(400, { __type: 'UsernameExistsException', message: 'x' }).signUp('a@b.co', 'p'),
    ).toEqual({
      ok: false,
      code: 'ACCOUNT_EXISTS',
    })
    expect(await reply(500, { __type: 'InternalErrorException' }).forgotPassword('a@b.co')).toEqual(
      {
        ok: false,
        code: 'SERVER',
      },
    )
    const offline = new CognitoClient(config, () => Promise.reject(new Error('offline')))
    expect(await offline.resendCode('a@b.co')).toEqual({ ok: false, code: 'NETWORK' })
  })

  it('sends the right operation and fields for each step', async () => {
    const seen: { target: string; body: Record<string, unknown> }[] = []
    const client = new CognitoClient(config, (_u, init) => {
      seen.push({
        target: String((init.headers as Record<string, string>)['x-amz-target'])
          .split('.')
          .pop()!,
        body: JSON.parse(String(init.body)),
      })
      return Promise.resolve(json(200, {}))
    })
    await client.signUp('a@b.co', 'P1!')
    await client.confirmSignUp('a@b.co', '123456')
    await client.resendCode('a@b.co')
    await client.forgotPassword('a@b.co')
    await client.resetPassword('a@b.co', '123456', 'N2!')
    expect(seen.map((s) => s.target)).toEqual([
      'SignUp',
      'ConfirmSignUp',
      'ResendConfirmationCode',
      'ForgotPassword',
      'ConfirmForgotPassword',
    ])
    expect(seen[0]!.body).toMatchObject({
      Username: 'a@b.co',
      UserAttributes: [{ Name: 'email', Value: 'a@b.co' }],
    })
    expect(seen[4]!.body).toMatchObject({ ConfirmationCode: '123456', Password: 'N2!' })
  })
})

describe('account form steps in the service', () => {
  const tokens = (): Tokens => ({
    idToken: jwt({ email: 'a@b.co' }),
    refreshToken: 'refresh-form',
    expiresIn: 3600,
  })
  const ok = <T>(value: T): CognitoResult<T> => ({ ok: true, value })
  function setup(overrides: Partial<CognitoApi> = {}, secure = true) {
    const dir = mkdtempSync(join(tmpdir(), 'engclaw-form-'))
    const file = join(dir, 'engclaw-session.json')
    const calls: string[] = []
    const cognito: CognitoApi = {
      signInWithPassword: async () => (calls.push('signIn'), ok(tokens())),
      signUp: async () => (calls.push('signUp'), ok(null)),
      confirmSignUp: async () => (calls.push('confirm'), ok(null)),
      resendCode: async () => (calls.push('resend'), ok(null)),
      forgotPassword: async () => (calls.push('forgot'), ok(null)),
      resetPassword: async () => (calls.push('reset'), ok(null)),
      ...overrides,
    }
    const service = new EngclawAccountService({
      config,
      store: new EngclawSessionStore(file, cipher(secure)),
      cognito,
      fetch: () => Promise.resolve(json(200, { planId: 'free', status: 'free', entitlements: {} })),
      openExternal: async () => undefined,
    })
    return { service, file, dir, calls }
  }

  it('signs in with a password and keeps no password anywhere', async () => {
    const { service, file, dir } = setup()
    const res = await service.signInPassword('a@b.co', 'Plain-Secret-9!')
    expect(res).toMatchObject({
      ok: true,
      next: 'signed-in',
      status: { state: 'signed-in', email: 'a@b.co' },
    })
    expect(JSON.stringify(res)).not.toMatch(/Plain-Secret|refresh-form/)
    for (const f of readdirSync(dir))
      expect(readFileSync(join(dir, f), 'utf8')).not.toMatch(/Plain-Secret|refresh-form/)
    expect(existsSync(file)).toBe(true)
  })

  it('walks sign up -> code -> signed in', async () => {
    const { service, calls } = setup()
    expect(await service.signUp('a@b.co', 'P1!aaaaaa')).toMatchObject({ ok: true, next: 'confirm' })
    expect(await service.resendCode('a@b.co')).toMatchObject({ ok: true, next: 'confirm' })
    expect(await service.confirmSignUp('a@b.co', '123456', 'P1!aaaaaa')).toMatchObject({
      ok: true,
      next: 'signed-in',
      status: { state: 'signed-in' },
    })
    expect(calls).toEqual(['signUp', 'resend', 'confirm', 'signIn'])
  })

  it('walks forgot password -> new password -> signed in', async () => {
    const { service, calls } = setup()
    expect(await service.forgotPassword('a@b.co')).toMatchObject({ ok: true, next: 'reset' })
    expect(await service.resetPassword('a@b.co', '123456', 'New-pass-1!')).toMatchObject({
      ok: true,
      next: 'signed-in',
    })
    expect(calls).toEqual(['forgot', 'reset', 'signIn'])
  })

  it('goes back to the sign-in step when only the sign-in after confirming fails', async () => {
    const { service } = setup({ signInWithPassword: async () => ({ ok: false, code: 'NETWORK' }) })
    expect(await service.confirmSignUp('a@b.co', '123456', 'P1!aaaaaa')).toMatchObject({
      ok: true,
      next: 'sign-in',
      status: { state: 'signed-out' },
    })
  })

  it('passes through form errors with the status', async () => {
    const { service } = setup({
      signInWithPassword: async () => ({ ok: false, code: 'UNCONFIRMED' }),
      signUp: async () => ({ ok: false, code: 'USE_GOOGLE' }),
      confirmSignUp: async () => ({ ok: false, code: 'CODE_WRONG' }),
    })
    expect(await service.signInPassword('a@b.co', 'x')).toMatchObject({
      ok: false,
      code: 'UNCONFIRMED',
    })
    expect(await service.signUp('a@b.co', 'x')).toMatchObject({ ok: false, code: 'USE_GOOGLE' })
    expect(await service.confirmSignUp('a@b.co', '123456', 'x')).toMatchObject({
      ok: false,
      code: 'CODE_WRONG',
    })
    expect(service.status().state).toBe('signed-out')
  })

  it('refuses sign-in and sign-up when the OS cannot encrypt, and without a Cognito client', async () => {
    const insecure = setup({}, false)
    expect(await insecure.service.signInPassword('a@b.co', 'x')).toMatchObject({
      ok: false,
      code: 'SECURE_STORAGE_UNAVAILABLE',
    })
    expect(await insecure.service.signUp('a@b.co', 'x')).toMatchObject({
      ok: false,
      code: 'SECURE_STORAGE_UNAVAILABLE',
    })
    expect(insecure.calls).toEqual([])
    const bare = new EngclawAccountService({
      config: null,
      store: new EngclawSessionStore(
        join(mkdtempSync(join(tmpdir(), 'engclaw-form-')), 's.json'),
        cipher(),
      ),
      fetch: () => Promise.reject(new Error('no')),
      openExternal: async () => undefined,
    })
    expect(await bare.signInPassword('a@b.co', 'x')).toMatchObject({
      ok: false,
      code: 'NOT_CONFIGURED',
    })
  })
})
