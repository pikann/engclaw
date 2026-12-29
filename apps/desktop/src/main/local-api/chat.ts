// One turn with the AI provider for an app on this computer (ENGC-345). The app brings the system
// prompt, the history and the tools; the answer is text, or one tool call for that app to run.
// Engclaw adds nothing of its own to what is asked.
// Nothing here logs, and no provider error leaves as it is: both would carry what was said.
import { APICallError, generateText, jsonSchema, tool, type ModelMessage, type ToolSet } from 'ai'
import { z } from 'zod'
import { createModel } from '../agent/model'
import { AgentError } from '../agent/types'
import type { FetchLike, ProviderConfig } from '../llm/provider'
import { errorCode, withTokenLimitName } from '../llm/translate'
import { LocalApiError } from './server'

const MAX_SYSTEM = 8000
const MAX_CONTENT = 4000
const MAX_MESSAGES = 64
const MAX_TOOLS = 16
/** Room for a reasoning model to think before it answers. */
const MAX_OUTPUT_TOKENS = 1000
const TIMEOUT_MS = 30_000

const Name = z.string().regex(/^[\w-]{1,64}$/)
const Id = z.string().min(1).max(200)
const Content = z.string().min(1).max(MAX_CONTENT)
const ToolCall = z.object({
  id: Id,
  name: Name,
  arguments: z.record(z.string(), z.unknown()).default({}),
})
const Message = z.union([
  z.object({ role: z.enum(['user', 'assistant']), content: Content }),
  z.object({ role: z.literal('assistant'), toolCall: ToolCall }),
  z.object({ role: z.literal('tool'), toolCallId: Id, result: z.unknown() }),
])

const Request = z.object({
  system: z.string().max(MAX_SYSTEM).optional(),
  /** Oldest first. A tool result follows the call it answers. */
  messages: z.array(Message).min(1).max(MAX_MESSAGES),
  tools: z
    .array(
      z.object({
        name: Name,
        description: z.string().max(1000),
        parameters: z.record(z.string(), z.unknown()),
      }),
    )
    .max(MAX_TOOLS)
    .default([]),
})
type Request = z.infer<typeof Request>

export type ChatReply =
  { text: string } | { toolCall: { id: string; name: string; arguments: Record<string, unknown> } }

export interface ChatDeps {
  llm: () => ProviderConfig | null
  fetch: FetchLike
  timeoutMs?: number
}

const badRequest = (): LocalApiError =>
  new LocalApiError(400, 'BAD_REQUEST', 'the chat is not in the expected shape')

/** The history as the model takes it, which names the tool a result belongs to. */
function toModelMessages(messages: Request['messages']): ModelMessage[] {
  const called = new Map<string, string>()
  return messages.map((m): ModelMessage => {
    if (m.role === 'tool') {
      const toolName = called.get(m.toolCallId)
      if (toolName === undefined) throw badRequest()
      return {
        role: 'tool',
        content: [
          {
            type: 'tool-result',
            toolCallId: m.toolCallId,
            toolName,
            output: { type: 'json', value: (m.result ?? null) as never },
          },
        ],
      }
    }
    if ('toolCall' in m) {
      const { id, name, arguments: input } = m.toolCall
      called.set(id, name)
      return {
        role: 'assistant',
        content: [{ type: 'tool-call', toolCallId: id, toolName: name, input }],
      }
    }
    return { role: m.role, content: m.content }
  })
}

const failures: Record<string, [status: number, code: string, message: string]> = {
  NO_PROVIDER: [409, 'NO_PROVIDER', 'no AI provider is set up'],
  UNAUTHORIZED: [401, 'UNAUTHORIZED', 'the AI provider refused the sign-in or key'],
  QUOTA: [402, 'QUOTA_EXCEEDED', 'the AI allowance is used up'],
  RATE_LIMIT: [429, 'RATE_LIMITED', 'the AI provider is receiving too many requests'],
  TIMEOUT: [504, 'TIMEOUT', 'the AI provider took too long'],
  CUT_OFF: [502, 'CUT_OFF', 'the reply stopped at the token limit'],
  FAILED: [502, 'FAILED', 'the AI provider gave no usable reply'],
}
const failure = (code: string): LocalApiError =>
  new LocalApiError(...(failures[code] ?? failures['FAILED']!))

/** The sign-in check runs inside the request, so the SDK may hand its error on wrapped. */
function signedOut(error: unknown): boolean {
  if (error instanceof AgentError) return error.code === 'AUTH_EXPIRED'
  return error instanceof Error && error.cause !== undefined && signedOut(error.cause)
}

export async function chat(body: unknown, deps: ChatDeps): Promise<ChatReply> {
  const parsed = Request.safeParse(body)
  if (!parsed.success) throw badRequest()
  const request = parsed.data
  const messages = toModelMessages(request.messages)
  const config = deps.llm()
  if (!config) throw failure('NO_PROVIDER')
  const deadline = AbortSignal.timeout(deps.timeoutMs ?? TIMEOUT_MS)
  let connectTimedOut = (): boolean => false
  try {
    const { model, timedOut } = createModel(config, withTokenLimitName(deps.fetch))
    connectTimedOut = timedOut
    const tools: ToolSet = Object.fromEntries(
      request.tools.map(({ name, description, parameters }) => [
        name,
        tool({ description, inputSchema: jsonSchema(parameters) }),
      ]),
    )
    const { text, toolCalls, finishReason } = await generateText({
      model,
      instructions: request.system,
      messages,
      tools,
      maxOutputTokens: MAX_OUTPUT_TOKENS,
      maxRetries: 0,
      abortSignal: deadline,
    })
    // Stopped at the token limit: neither the text nor a tool call's arguments are whole.
    if (finishReason === 'length') throw failure('CUT_OFF')
    // One tool call a turn: the caller runs it and asks again with the result.
    const call = toolCalls[0]
    if (call) {
      // Unreadable arguments, or a tool that was not offered: nothing the caller should run.
      const input: unknown = call.input
      if (('invalid' in call && call.invalid) || typeof input !== 'object' || input === null)
        throw failure('FAILED')
      return {
        toolCall: {
          id: call.toolCallId,
          name: call.toolName,
          arguments: input as Record<string, unknown>,
        },
      }
    }
    const reply = text.trim()
    if (!reply) throw failure('FAILED')
    return { text: reply }
  } catch (error) {
    if (error instanceof LocalApiError) throw error
    if (deadline.aborted || connectTimedOut()) throw failure('TIMEOUT')
    if (signedOut(error)) throw failure('UNAUTHORIZED')
    if (error instanceof AgentError)
      throw failure(error.code === 'QUOTA_EXCEEDED' ? 'QUOTA' : error.code)
    throw failure(APICallError.isInstance(error) ? errorCode(error) : 'FAILED')
  }
}
