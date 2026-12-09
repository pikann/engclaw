import type { WireChange } from './tables'

/** What the sync API answered, or why it did not. */
export type SyncFailure =
  | { code: 'NETWORK' }
  /** The token was refused even after a renewal: the person must sign in again. */
  | { code: 'AUTH' }
  /** The plan's sync storage is full. `limit` names which of items, bytes. */
  | { code: 'QUOTA'; limit: string; max: number }
  /** The server is busy or down: try again later, after `retryAfterMs`. */
  | { code: 'BUSY'; retryAfterMs: number }
  | { code: 'FAILED'; status: number }

export type SyncResult<T> = { ok: true; value: T } | ({ ok: false } & SyncFailure)

export interface Entry extends WireChange {
  seq: number
}
export interface PullPage {
  epoch: number
  head: number
  changes: Entry[]
  nextSeq: number
  more: boolean
}
export interface PushResult {
  epoch: number
  head: number
  accepted: number
}
export interface CloudStatus {
  epoch: number
  head: number
  items: number
  bytes: number
  recordingBytes: number
  limits: { items: number; bytes: number; recordingBytes: number }
}

export interface SyncClientDeps {
  /** The API origin and version prefix, like `https://api.engclaw.org/v1`. */
  apiBase: string | (() => string | null)
  fetch: (url: string, init: RequestInit) => Promise<Response>
  /** A valid ID token, or null when signed out. */
  token: () => Promise<string | null>
  /** Forces a renewal after a 401; null when the sign-in ended. */
  renew: () => Promise<string | null>
  timeoutMs?: number
}

/** The sync routes of the Engclaw API (engclaw-infra, `services/api/internal/sync`). */
export class SyncClient {
  constructor(private readonly deps: SyncClientDeps) {}

  push(changes: WireChange[]): Promise<SyncResult<PushResult>> {
    return this.call('POST', '/sync/push', { changes })
  }

  pull(since: number, limit = 200): Promise<SyncResult<PullPage>> {
    return this.call('GET', `/sync/pull?since=${since}&limit=${limit}`)
  }

  status(): Promise<SyncResult<CloudStatus>> {
    return this.call('GET', '/sync/status')
  }

  /** Deletes the cloud copy: the entities and the recordings. */
  erase(): Promise<SyncResult<PushResult>> {
    return this.call('DELETE', '/sync')
  }

  private async call<T>(method: string, path: string, body?: unknown): Promise<SyncResult<T>> {
    const base = typeof this.deps.apiBase === 'function' ? this.deps.apiBase() : this.deps.apiBase
    let token = base ? await this.deps.token() : null
    if (base === null || base === '' || token === null) return { ok: false, code: 'AUTH' }
    for (let attempt = 0; attempt < 2; attempt++) {
      let res: Response
      try {
        res = await this.deps.fetch(`${base}${path}`, {
          method,
          headers: {
            authorization: token,
            ...(body === undefined ? {} : { 'content-type': 'application/json' }),
          },
          body: body === undefined ? undefined : JSON.stringify(body),
          signal: AbortSignal.timeout(this.deps.timeoutMs ?? 30_000),
        })
      } catch {
        return { ok: false, code: 'NETWORK' }
      }
      if (res.status === 401 && attempt === 0) {
        try {
          token = await this.deps.renew()
        } catch {
          return { ok: false, code: 'NETWORK' }
        }
        if (token === null) return { ok: false, code: 'AUTH' }
        continue
      }
      return this.read<T>(res)
    }
    return { ok: false, code: 'AUTH' }
  }

  private async read<T>(res: Response): Promise<SyncResult<T>> {
    if (res.status === 401 || res.status === 403) return { ok: false, code: 'AUTH' }
    let body: unknown = null
    try {
      body = await res.json()
    } catch {
      // Not JSON: judged by the status alone.
    }
    if (res.ok)
      return body === null
        ? { ok: false, code: 'FAILED', status: res.status }
        : { ok: true, value: body as T }
    const error = (
      body as { error?: { code?: string; details?: { limit?: string; max?: number } } } | null
    )?.error
    if (res.status === 413 && error?.code === 'SYNC_QUOTA_EXCEEDED')
      return {
        ok: false,
        code: 'QUOTA',
        limit: error.details?.limit ?? 'sync.items',
        max: error.details?.max ?? 0,
      }
    if (res.status === 503 || res.status === 429 || res.status >= 500) {
      const after = Number(res.headers.get('retry-after'))
      return {
        ok: false,
        code: 'BUSY',
        retryAfterMs: Number.isFinite(after) && after > 0 ? after * 1000 : 0,
      }
    }
    return { ok: false, code: 'FAILED', status: res.status }
  }
}
