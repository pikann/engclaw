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

/**
 * Reads the cloud address from the environment (staging builds and local runs set it; a release
 * build bakes the production client id in). Null when the client id is missing or an address is not
 * HTTPS: the app then offers no sign-in.
 */
export function loadCloudConfig(env: NodeJS.ProcessEnv): EngclawCloudConfig | null {
  const clientId = (env['ENGCLAW_CLIENT_ID'] ?? '').trim()
  const authBase = httpsOrigin(env['ENGCLAW_AUTH_BASE'] || DEFAULT_AUTH_BASE)
  const apiBase = httpsOrigin(env['ENGCLAW_API_BASE'] || DEFAULT_API_BASE)
  const userPoolId = (env['ENGCLAW_USER_POOL_ID'] ?? '').trim()
  if (!/^[A-Za-z0-9]{10,64}$/.test(clientId) || !authBase || !apiBase) return null
  if (!/^[a-z]{2}-[a-z]+-\d_[A-Za-z0-9]+$/.test(userPoolId)) return null
  return { authBase, apiBase, clientId, userPoolId }
}
