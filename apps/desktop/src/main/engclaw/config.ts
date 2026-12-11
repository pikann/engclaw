/** Where the Engclaw cloud lives. Public values only: the client id is not a secret. */
export interface EngclawCloudConfig {
  /** Cognito managed login origin, no trailing slash. */
  authBase: string
  /** API origin and version prefix, no trailing slash. */
  apiBase: string
  clientId: string
  /** Cognito user pool id, like `ap-southeast-1_abc123`: the account form signs in against it directly. */
  userPoolId: string
}

/** Cognito only redirects to registered URLs, so these must match `DESKTOP_CALLBACK_URLS` in engclaw-infra. */
export const CALLBACK_PORTS: readonly number[] = [27631, 27632, 27633]
export const CALLBACK_PATH = '/auth/callback'

const DEFAULT_AUTH_BASE = 'https://auth.engclaw.org'
const DEFAULT_API_BASE = 'https://api.engclaw.org/v1'

/** What each identifier must look like. The release workflow checks the same shapes before it builds. */
export const IDENTIFIER_SHAPES = {
  ENGCLAW_CLIENT_ID: /^[A-Za-z0-9]{10,64}$/,
  ENGCLAW_USER_POOL_ID: /^[a-z]{2}-[a-z]+-\d_[A-Za-z0-9]+$/,
} as const

const httpsOrigin = (raw: string): string | null => {
  try {
    const u = new URL(raw)
    return u.protocol === 'https:' && u.username === '' && u.password === ''
      ? u.origin + (u.pathname === '/' ? '' : u.pathname.replace(/\/$/, ''))
      : null
  } catch {
    return null
  }
}

/** Replaced by electron-vite at build time (`define`) with the `ENGCLAW_*` values the build ran with. */
declare const __ENGCLAW_CLOUD__:
  Partial<Record<'clientId' | 'userPoolId' | 'authBase' | 'apiBase', string>> | undefined

const baked = (): NonNullable<typeof __ENGCLAW_CLOUD__> =>
  typeof __ENGCLAW_CLOUD__ === 'undefined' ? {} : __ENGCLAW_CLOUD__

/**
 * Reads the cloud address. The values the build ran with (`ENGCLAW_*` when `electron-vite build` ran, set by the
 * release workflow) are the defaults, so a packaged app works when double-clicked; a real environment variable
 * overrides them at run time (staging, local runs). Null when the client id or user pool is missing or an address is
 * not HTTPS: the app then offers no sign-in.
 */
export function loadCloudConfig(env: NodeJS.ProcessEnv): EngclawCloudConfig | null {
  const b = baked()
  const clientId = (env['ENGCLAW_CLIENT_ID'] || b.clientId || '').trim()
  const authBase = httpsOrigin(env['ENGCLAW_AUTH_BASE'] || b.authBase || DEFAULT_AUTH_BASE)
  const apiBase = httpsOrigin(env['ENGCLAW_API_BASE'] || b.apiBase || DEFAULT_API_BASE)
  const userPoolId = (env['ENGCLAW_USER_POOL_ID'] || b.userPoolId || '').trim()
  if (!IDENTIFIER_SHAPES.ENGCLAW_CLIENT_ID.test(clientId) || !authBase || !apiBase) return null
  if (!IDENTIFIER_SHAPES.ENGCLAW_USER_POOL_ID.test(userPoolId)) return null
  return { authBase, apiBase, clientId, userPoolId }
}
