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
/** A short-lived link to the recording store, and the headers a PUT to it needs. */
export interface Link {
  url: string
  headers?: Record<string, string>
  expiresAt: string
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

  /** A link to upload one recording to; the server counts it against the plan before it answers. */
  uploadUrl(attemptId: string, bytes: number): Promise<SyncResult<Link>> {
    return this.call('POST', '/sync/recordings/upload-url', { attemptId, bytes })
  }

  /** A link to download one recording from; FAILED with status 404 when it is not (yet) in the cloud. */
  downloadUrl(attemptId: string): Promise<SyncResult<Link>> {
    return this.call('POST', '/sync/recordings/download-url', { attemptId })
  }

  /** Sends the bytes to a link from `uploadUrl`, with the headers it asked for. Not an API call: no token. */
  async putBlob(link: Link, body: Uint8Array): Promise<SyncFailure | null> {
    try {
      const res = await this.deps.fetch(link.url, {
        method: 'PUT',
        headers: link.headers,
        body: new Blob([body as BlobPart]),
        signal: AbortSignal.timeout(this.deps.timeoutMs ?? 120_000),
      })
      if (res.ok) return null
      return res.status >= 500 || res.status === 429
        ? { code: 'BUSY', retryAfterMs: 0 }
        : { code: 'FAILED', status: res.status }
    } catch {
      return { code: 'NETWORK' }
    }
  }

  /** The bytes behind a link from `downloadUrl`. */
  async getBlob(link: Link): Promise<SyncResult<Uint8Array>> {
    try {
      const res = await this.deps.fetch(link.url, {
        method: 'GET',
        signal: AbortSignal.timeout(this.deps.timeoutMs ?? 120_000),
      })
      if (!res.ok)
        return res.status >= 500 || res.status === 429
          ? { ok: false, code: 'BUSY', retryAfterMs: 0 }
          : { ok: false, code: 'FAILED', status: res.status }
      return { ok: true, value: new Uint8Array(await res.arrayBuffer()) }
    } catch {
      return { ok: false, code: 'NETWORK' }
    }
  }

  /** Deletes the cloud copy: the entities and the recordings. */
  erase(): Promise<SyncResult<PushResult>> {
    return this.call('DELETE', '/sync')
  }

  private async call<T>(method: string, path: string, body?: unknown): Promise<SyncResult<T>> {
    const base = typeof this.deps.apiBase === 'function' ? this.deps.apiBase() : this.deps.apiBase
    let token: string | null
    try {
      token = base ? await this.deps.token() : null
    } catch {
      // The sign-in is intact but could not be renewed just now: the network, not the person, is the problem.
      return { ok: false, code: 'NETWORK' }
    }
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
