import type { EngclawErrorCode, EngclawFlowResult } from '@engclaw/ipc-contract'

export type AccountMode = 'signIn' | 'signUp' | 'confirm' | 'forgot' | 'reset'

export interface AccountValues {
  email: string
  password: string
  code: string
}

export type FieldKey = 'email' | 'password' | 'code'

/** Which fields each step shows, in order. `confirm` and `reset` carry the email and password from before. */
export const FIELDS: Record<AccountMode, readonly FieldKey[]> = {
  signIn: ['email', 'password'],
  signUp: ['email', 'password'],
  confirm: ['code'],
  forgot: ['email'],
  reset: ['code', 'password'],
}

/**
 * The user pool's password policy (engclaw-infra, AuthStack), ticked off while the person types.
 * Cognito is what enforces it; the website shows the same list.
 */
export const PASSWORD_RULES = [
  ['length', (v: string) => v.length >= 8],
  ['lower', (v: string) => /[a-z]/.test(v)],
  ['upper', (v: string) => /[A-Z]/.test(v)],
  ['digit', (v: string) => /\d/.test(v)],
  // Cognito's symbols; a space counts only inside the password.
  ['symbol', (v: string) => /[\^$*.[\]{}()?\-"!@#%&/\\,><':;|_~`+=]|\S \S/.test(v)],
] as const

const EMAIL = /^[^\s@]+@[^\s@]+$/

/** The fields that are empty or malformed before anything is sent; nothing secret is looked at beyond "is it empty". */
export function missingFields(mode: AccountMode, v: AccountValues): FieldKey[] {
  return FIELDS[mode].filter((f) => {
    if (f === 'email') return !EMAIL.test(v.email.trim())
    if (f === 'code') return !/^\d{6}$/.test(v.code.trim())
    return v.password === ''
  })
}

/** What the form shows after a step: a mode to move to, `done` when signed in, or the error to word. */
export type Outcome =
  | { kind: 'move'; mode: AccountMode }
  | { kind: 'done' }
  | { kind: 'error'; code: EngclawErrorCode; offerResend: boolean; modeAfter?: AccountMode }

export function outcomeOf(mode: AccountMode, res: EngclawFlowResult): Outcome {
  if (res.ok) {
    if (res.next === 'signed-in') return { kind: 'done' }
    if (res.next === 'confirm') return { kind: 'move', mode: 'confirm' }
    if (res.next === 'reset') return { kind: 'move', mode: 'reset' }
    return { kind: 'move', mode: 'signIn' }
  }
  // An unconfirmed address that tries to sign in goes to the code step, where a new code can be sent.
  const unconfirmed = res.code === 'UNCONFIRMED'
  return {
    kind: 'error',
    code: res.code,
    offerResend: unconfirmed || res.code === 'CODE_EXPIRED',
    modeAfter: unconfirmed && mode === 'signIn' ? 'confirm' : undefined,
  }
}

/** Errors that belong to a field, so it is marked invalid and focused. */
export function fieldOfError(code: EngclawErrorCode, mode: AccountMode): FieldKey | null {
  if (code === 'CODE_WRONG' || code === 'CODE_EXPIRED') return 'code'
  if (code === 'WEAK_PASSWORD') return 'password'
  if (code === 'INVALID_INPUT' || code === 'ACCOUNT_EXISTS' || code === 'USE_GOOGLE') return 'email'
  if (code === 'PLUS_EMAIL' || code === 'DISPOSABLE_EMAIL') return 'email'
  if (code === 'BAD_CREDENTIALS') return mode === 'signIn' ? 'password' : null
  return null
}

/** The message to show for a code. A timeout reads as a sign-in that did not finish. */
export const errorKeyOf = (code: EngclawErrorCode): EngclawErrorCode =>
  code === 'TIMEOUT' ? 'DENIED' : code
