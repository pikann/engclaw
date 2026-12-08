import { visibleUserText } from './ask-agent'
import type {
  AgentCard,
  AgentErrorCode,
  AgentMessage,
  GrammarFeedback,
  PronunciationFinding,
  TranslateErrorCode,
} from '@engclaw/ipc-contract'

export type ConverseError = AgentErrorCode | 'FAILED'

export type ConverseTurn = 'idle' | 'listening' | 'thinking' | 'speaking'

export interface ConverseMessage {
  id: string
  role: 'user' | 'assistant'
  text: string
  cards?: AgentCard[]
  streaming?: boolean
  interrupted?: boolean
  /** Spoken, but its pronunciation could not be checked, and this one says so. */
  unchecked?: boolean
  /** The id of the stored learner message, once it was accepted. */
  serverId?: number
  /** Words of a spoken message with a sound to work on. */
  findings?: PronunciationFinding[]
  /** The learner corrected what was transcribed. */
  edited?: boolean
  /** Grammar and wording feedback on a learner message (ENGC-278). */
  grammar?: GrammarFeedback
  /** The grammar check is running, or could not be done. */
  grammarStatus?: 'checking' | 'failed'
  grammarError?: TranslateErrorCode
}

export interface ConverseState {
  turn: ConverseTurn
  conversationId: string | null
  requestId: string | null
  messages: ConverseMessage[]
  error: ConverseError | null
  errorDetail: string | null
}

export const initialConverse: ConverseState = {
  turn: 'idle',
  conversationId: null,
  requestId: null,
  messages: [],
  error: null,
  errorDetail: null,
}

export type ConverseEvent =
  | { type: 'listen' }
  | { type: 'stop-listening' }
  | { type: 'transcribing' }
  | ({
      type: 'heard'
      text: string
      /** The id the message gets on screen, to refer to it later. */
      id?: string
      /** The message this one corrects: it and everything after it make way. */
      replaces?: string
    } & Pick<ConverseMessage, 'unchecked' | 'findings' | 'edited'>)
  | { type: 'sent'; conversationId: string; requestId: string; messageId?: number }
  | { type: 'findings'; id: string; findings: PronunciationFinding[] }
  | { type: 'grammar'; id: string; status: 'checking' }
  | { type: 'grammar'; id: string; status: 'failed'; code: TranslateErrorCode }
  | { type: 'grammar'; id: string; feedback: GrammarFeedback }
  | { type: 'delta'; requestId: string; text: string }
  | {
      type: 'done'
      requestId: string
      conversationId: string
      text: string
      cards: AgentCard[]
    }
  | { type: 'cancelled'; requestId: string }
  | { type: 'error'; requestId: string; code: AgentErrorCode; detail?: string }
  | { type: 'send-failed'; code: ConverseError }
  | { type: 'spoken' }
  | { type: 'interrupt' }
  | { type: 'load'; conversationId: string; messages: AgentMessage[] }
  | { type: 'reset' }

let seq = 0
export const localId = (): string => `l${++seq}`

/** The server keeps no partial reply, so a streaming one that ends without `done` is dropped. */
const dropStreamingReply = (messages: ConverseMessage[]): ConverseMessage[] =>
  messages.at(-1)?.streaming ? messages.slice(0, -1) : messages

export function converseReducer(s: ConverseState, e: ConverseEvent): ConverseState {
  switch (e.type) {
    case 'listen':
      return { ...s, turn: 'listening', error: null, errorDetail: null }
    case 'stop-listening':
      // Also ends the transcribing phase (turn 'thinking' before a request exists): an empty
      // transcript or a cancel there would otherwise leave the screen stuck on "thinking".
      return s.turn === 'listening' || (s.turn === 'thinking' && s.requestId === null)
        ? { ...s, turn: 'idle' }
        : s
    case 'transcribing':
      return { ...s, turn: 'thinking', error: null, errorDetail: null }
    case 'heard': {
      const from = e.replaces ? s.messages.findIndex((m) => m.id === e.replaces) : -1
      return {
        ...s,
        turn: 'thinking',
        error: null,
        errorDetail: null,
        messages: [
          ...(from < 0 ? s.messages : s.messages.slice(0, from)),
          {
            id: e.id ?? localId(),
            role: 'user',
            text: visibleUserText(e.text),
            ...(e.unchecked ? { unchecked: true } : {}),
            ...(e.findings?.length ? { findings: e.findings } : {}),
            ...(e.edited ? { edited: true } : {}),
          },
        ],
      }
    }
    case 'sent': {
      const said = s.messages.map((m) => m.role).lastIndexOf('user')
      return {
        ...s,
        conversationId: e.conversationId,
        requestId: e.requestId,
        messages: [
          ...s.messages.map((m, k) =>
            k === said && e.messageId !== undefined ? { ...m, serverId: e.messageId } : m,
          ),
          { id: localId(), role: 'assistant', text: '', streaming: true },
        ],
      }
    }
    case 'findings':
      return {
        ...s,
        messages: s.messages.map((m) => (m.id === e.id ? { ...m, findings: e.findings } : m)),
      }
    case 'grammar':
      return {
        ...s,
        messages: s.messages.map((m) => {
          if (m.id !== e.id) return m
          const rest = { ...m }
          delete rest.grammarStatus
          delete rest.grammarError
          if ('feedback' in e) return { ...rest, grammar: e.feedback }
          return e.status === 'failed'
            ? { ...rest, grammarStatus: 'failed', grammarError: e.code }
            : { ...rest, grammarStatus: 'checking' }
        }),
      }
    case 'delta': {
      if (e.requestId !== s.requestId) return s
      const last = s.messages.at(-1)
      if (!last?.streaming) return s
      return {
        ...s,
        messages: [...s.messages.slice(0, -1), { ...last, text: last.text + e.text }],
      }
    }
    case 'done': {
      if (e.requestId !== s.requestId) return s
      const draft = s.messages.at(-1)?.streaming ? s.messages.at(-1) : undefined
      const rest = draft ? s.messages.slice(0, -1) : s.messages
      return {
        ...s,
        turn: 'speaking',
        requestId: null,
        conversationId: e.conversationId,
        messages: [
          ...rest,
          { id: draft?.id ?? localId(), role: 'assistant', text: e.text, cards: e.cards },
        ],
      }
    }
    case 'cancelled':
      if (e.requestId !== s.requestId) return s
      return { ...s, turn: 'idle', requestId: null, messages: dropStreamingReply(s.messages) }
    case 'error':
      if (e.requestId !== s.requestId) return s
      return {
        ...s,
        turn: 'idle',
        requestId: null,
        error: e.code,
        errorDetail: e.detail ?? null,
        messages: dropStreamingReply(s.messages),
      }
    case 'send-failed':
      return { ...s, turn: 'idle', error: e.code, errorDetail: null }
    case 'spoken':
      return s.turn === 'speaking' ? { ...s, turn: 'idle' } : s
    case 'interrupt': {
      if (s.turn !== 'speaking') return s
      const last = s.messages.at(-1)
      return {
        ...s,
        turn: 'idle',
        messages:
          last?.role === 'assistant'
            ? [...s.messages.slice(0, -1), { ...last, interrupted: true }]
            : s.messages,
      }
    }
    case 'load':
      return {
        ...initialConverse,
        conversationId: e.conversationId,
        messages: e.messages.map((m) => ({
          id: `m${m.id}`,
          role: m.role,
          text: m.role === 'user' ? visibleUserText(m.text) : m.text,
          cards: m.cards,
          ...(m.role === 'user' ? { serverId: m.id } : {}),
          ...(m.findings ? { findings: m.findings } : {}),
          ...(m.edited ? { edited: true } : {}),
          ...(m.grammar ? { grammar: m.grammar } : {}),
        })),
      }
    case 'reset':
      return initialConverse
  }
}

/** A single word ("yes", "okay") has no grammar worth checking, and costs a call all the same. */
export function worthGrammarCheck(text: string, language: string): boolean {
  const segmenter = new Intl.Segmenter(language, { granularity: 'word' })
  const words = Array.from(segmenter.segment(text.trim())).filter((w) => w.isWordLike)
  // Chinese is segmented into words, and one segment can be a whole short phrase.
  return words.length > 1 || (language === 'zh' && [...text.trim()].length > 2)
}

export type CaptionsAnnouncement = 'shown' | 'hidden'

/** What a screen reader hears when captions flip; never the transcript itself. */
export const captionsAnnouncement = (visible: boolean): CaptionsAnnouncement =>
  visible ? 'shown' : 'hidden'

/** Alt+C toggles captions anywhere on the Converse screen. */
export const isCaptionsShortcut = (e: KeyboardEvent): boolean =>
  e.code === 'KeyC' && e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey
