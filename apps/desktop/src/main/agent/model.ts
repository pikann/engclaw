import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { APICallError, type LanguageModel } from 'ai'
import { parseBaseUrl, requestHeaders, type FetchLike, type ProviderConfig } from '../llm/provider'
import { AgentError } from './types'

/** A body that can be sent twice: the AI SDK sends JSON text. */
const replayable = (body: BodyInit | null | undefined): boolean =>
  body === undefined || body === null || typeof body === 'string'

/** Time to first response headers; reasoning models can think for a long while before streaming. */
const CONNECT_TIMEOUT_MS = 120_000

/** Pulls `error.message` out of an OpenAI- or Gemini-style error body (Gemini wraps it in an array). */
export function providerMessage(body: string): string | undefined {
  let text = body.trim()
  try {
    const json = JSON.parse(body) as unknown
    const first = Array.isArray(json) ? json[0] : json
    const msg = (first as { error?: { message?: unknown } } | null)?.error?.message
    if (typeof msg === 'string') text = msg
  } catch {
    // not JSON: fall back to the raw text
  }
  return text === '' ? undefined : text.slice(0, 300)
}

/** The codes of the Engclaw gateway's error body, `{ error: { code, details } }`. */
function gatewayError(body: string): AgentError | null {
  let error: { code?: unknown; details?: { resetsAt?: unknown } } | undefined
  try {
    error = (JSON.parse(body) as { error?: typeof error }).error
  } catch {
    return null
  }
  switch (error?.code) {
    case 'QUOTA_EXCEEDED':
      return new AgentError(
        'QUOTA_EXCEEDED',
        typeof error.details?.resetsAt === 'string' ? error.details.resetsAt : undefined,
      )
    case 'AI_UNAVAILABLE':
      return new AgentError('UNAVAILABLE')
    case 'RATE_LIMITED':
      return new AgentError('RATE_LIMIT')
    case 'AUTH_TOKEN_INVALID':
      return new AgentError('AUTH_EXPIRED')
    default:
      return null
  }
}

function statusError(status: number, detail?: string): AgentError {
  if (status === 401 || status === 403) return new AgentError('AUTH_EXPIRED', detail)
  if (status === 429) return new AgentError('RATE_LIMIT', detail)
  if (status >= 500) return new AgentError('SERVER', detail)
  return new AgentError('BAD_RESPONSE', detail)
}

/** Maps an SDK failure onto an `AgentError`; the provider's own message is kept as detail. */
export function toAgentError(e: unknown, timedOut: boolean): AgentError {
  if (e instanceof AgentError) return e
  if (APICallError.isInstance(e)) {
    const gateway = e.statusCode === undefined ? null : gatewayError(e.responseBody ?? '')
    if (gateway) return gateway
    if (e.statusCode !== undefined)
      return statusError(e.statusCode, providerMessage(e.responseBody ?? '') ?? undefined)
    return new AgentError(timedOut ? 'TIMEOUT' : 'NETWORK')
  }
  if (e instanceof Error && /JSON|parse|invalid/i.test(`${e.name} ${e.message}`))
    return new AgentError('BAD_RESPONSE')
  return new AgentError(timedOut ? 'TIMEOUT' : 'NETWORK')
}

/**
 * Chat Completions (OpenAI and compatible servers, Gemini's compatibility endpoint) via the Vercel AI SDK.
 * `timedOut()` reports whether the connect timeout fired, so a failure can be mapped to TIMEOUT.
 */
export function createModel(
  cfg: ProviderConfig,
  fetchFn: FetchLike,
): { model: LanguageModel; timedOut: () => boolean } {
  const parsed = parseBaseUrl(cfg.baseUrl)
  if (!parsed.ok) throw new AgentError('NO_PROVIDER')

  let timedOut = false
  const guardedFetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const connect = new AbortController()
    const timer = setTimeout(() => {
      timedOut = true
      connect.abort()
    }, CONNECT_TIMEOUT_MS)
    try {
      const headers = new Headers(init?.headers)
      if (cfg.auth) {
        const token = await cfg.auth()
        if (token === null) throw new AgentError('AUTH_EXPIRED')
        headers.set('Authorization', `Bearer ${token}`)
      }
      const send = (sent: Headers): Promise<Response> =>
        fetchFn(String(input), {
          ...init,
          headers: sent,
          redirect: 'error',
          signal: init?.signal ? AbortSignal.any([init.signal, connect.signal]) : connect.signal,
        })
      const response = await send(headers)
      // The token was refused (revoked, or it expired on the way): renew it and send the request once more.
      if (response.status === 401 && cfg.auth && cfg.refresh && replayable(init?.body)) {
        await response.body?.cancel().catch(() => undefined)
        const token = await cfg.refresh()
        if (token === null) throw new AgentError('AUTH_EXPIRED')
        const again = new Headers(headers)
        again.set('Authorization', `Bearer ${token}`)
        return await send(again)
      }
      return response
    } finally {
      clearTimeout(timer)
    }
  }

  const provider = createOpenAICompatible({
    name: 'engclaw',
    baseURL: parsed.url.href.replace(/\/+$/, ''),
    headers: requestHeaders(cfg),
    fetch: guardedFetch as typeof fetch,
  })
  return { model: provider.chatModel(cfg.model), timedOut: () => timedOut }
}
