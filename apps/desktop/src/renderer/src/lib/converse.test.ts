import { describe, expect, it } from 'vitest'
import {
  captionsAnnouncement,
  converseReducer,
  initialConverse,
  isCaptionsShortcut,
  worthGrammarCheck,
  type ConverseEvent,
  type ConverseState,
} from './converse'

const run = (events: ConverseEvent[], from: ConverseState = initialConverse) =>
  events.reduce(converseReducer, from)

const card = { type: 'vocabulary', word: 'market', meaning: 'a place to buy things' } as const

describe('converse turn', () => {
  it('marks only the message whose pronunciation could not be checked', () => {
    const s = run([
      { type: 'heard', text: 'one', unchecked: true },
      { type: 'heard', text: 'two', unchecked: false },
    ])
    expect(s.messages.map((m) => m.unchecked)).toEqual([true, undefined])
  })

  it('goes listening -> thinking -> speaking -> idle with both messages kept', () => {
    let s = run([{ type: 'listen' }])
    expect(s.turn).toBe('listening')
    s = run([{ type: 'transcribing' }], s)
    expect(s).toMatchObject({ turn: 'thinking', messages: [] })
    s = run([{ type: 'heard', text: 'Hello there' }], s)
    expect(s.turn).toBe('thinking')
    s = run([{ type: 'sent', conversationId: 'c1', requestId: 'r1' }], s)
    s = run([{ type: 'delta', requestId: 'r1', text: 'Hi! ' }], s)
    s = run([{ type: 'delta', requestId: 'r1', text: 'How are you?' }], s)
    expect(s.messages.at(-1)).toMatchObject({
      role: 'assistant',
      text: 'Hi! How are you?',
      streaming: true,
    })
    s = run(
      [
        {
          type: 'done',
          requestId: 'r1',
          conversationId: 'c1',
          text: 'Hi! How are you?',
          cards: [],
        },
      ],
      s,
    )
    expect(s.turn).toBe('speaking')
    expect(s.messages.at(-1)?.streaming).toBeUndefined()
    s = run([{ type: 'spoken' }], s)
    expect(s.turn).toBe('idle')
    expect(s.messages.map((m) => [m.role, m.text])).toEqual([
      ['user', 'Hello there'],
      ['assistant', 'Hi! How are you?'],
    ])
    expect(s.conversationId).toBe('c1')
  })

  it('stop-listening ends the transcribing phase, so an empty transcript or a cancel is not stuck', () => {
    const transcribing = run([{ type: 'listen' }, { type: 'transcribing' }])
    expect(transcribing.turn).toBe('thinking')
    expect(run([{ type: 'stop-listening' }], transcribing).turn).toBe('idle')
  })

  it('stop-listening does not interrupt a reply that is already being generated', () => {
    const replying = run([
      { type: 'heard', text: 'a' },
      { type: 'sent', conversationId: 'c', requestId: 'r1' },
    ])
    expect(run([{ type: 'stop-listening' }], replying)).toEqual(replying)
  })

  it('ignores events of another request', () => {
    const s = run([
      { type: 'heard', text: 'a' },
      { type: 'sent', conversationId: 'c', requestId: 'r1' },
      { type: 'delta', requestId: 'old', text: 'zzz' },
      { type: 'done', requestId: 'old', conversationId: 'c', text: 'zzz', cards: [] },
    ])
    expect(s.turn).toBe('thinking')
    expect(s.messages.map((m) => m.text)).toEqual(['a', ''])
  })

  it('barge-in while speaking keeps the reply and returns to listening', () => {
    const s = run([
      { type: 'heard', text: 'a' },
      { type: 'sent', conversationId: 'c', requestId: 'r' },
      { type: 'done', requestId: 'r', conversationId: 'c', text: 'Long reply', cards: [] },
      { type: 'interrupt' },
      { type: 'listen' },
    ])
    expect(s.turn).toBe('listening')
    expect(s.messages.at(-1)).toMatchObject({ text: 'Long reply', interrupted: true })
  })

  it('cancelling while thinking drops the empty reply and keeps the question', () => {
    const s = run([
      { type: 'heard', text: 'a' },
      { type: 'sent', conversationId: 'c', requestId: 'r' },
      { type: 'delta', requestId: 'r', text: 'Par' },
      { type: 'cancelled', requestId: 'r' },
    ])
    expect(s.turn).toBe('idle')
    expect(s.messages.map((m) => m.role)).toEqual(['user'])
  })

  it('an error keeps the conversation and records the code', () => {
    const s = run([
      { type: 'heard', text: 'a' },
      { type: 'sent', conversationId: 'c', requestId: 'r' },
      { type: 'error', requestId: 'r', code: 'NETWORK' },
    ])
    expect(s).toMatchObject({ turn: 'idle', error: 'NETWORK' })
    expect(s.messages).toHaveLength(1)
  })

  it('keeps the cards of a finished reply on its message', () => {
    const s = run([
      { type: 'heard', text: 'a' },
      { type: 'sent', conversationId: 'c', requestId: 'r' },
      { type: 'done', requestId: 'r', conversationId: 'c', text: 'ok', cards: [card] },
    ])
    expect(s.messages.at(-1)).toMatchObject({ role: 'assistant', text: 'ok', cards: [card] })
  })

  it('loading a conversation replaces the transcript and new starts empty', () => {
    const s = run([
      {
        type: 'load',
        conversationId: 'c9',
        messages: [
          { id: 1, role: 'user', text: 'hi', createdAt: 1, cards: [] },
          { id: 2, role: 'assistant', text: 'yo', createdAt: 2, cards: [card] },
        ],
      },
    ])
    expect(s.conversationId).toBe('c9')
    expect(s.messages).toEqual([
      { id: 'm1', role: 'user', serverId: 1, text: 'hi', cards: [] },
      { id: 'm2', role: 'assistant', text: 'yo', cards: [card] },
    ])
    expect(run([{ type: 'reset' }], s)).toEqual(initialConverse)
  })
})

describe('captions', () => {
  it('announces the state change, not the transcript', () => {
    expect(captionsAnnouncement(true)).toBe('shown')
    expect(captionsAnnouncement(false)).toBe('hidden')
  })

  it('shortcut is Alt+C without other modifiers', () => {
    const key = (o: Partial<KeyboardEvent>): KeyboardEvent =>
      ({
        code: 'KeyC',
        altKey: true,
        ctrlKey: false,
        metaKey: false,
        shiftKey: false,
        ...o,
      }) as KeyboardEvent
    expect(isCaptionsShortcut(key({}))).toBe(true)
    expect(isCaptionsShortcut(key({ altKey: false }))).toBe(false)
    expect(isCaptionsShortcut(key({ metaKey: true }))).toBe(false)
    expect(isCaptionsShortcut(key({ code: 'KeyV' }))).toBe(false)
  })
})

describe('correcting a message', () => {
  const finding = {
    position: 0,
    word: 'three',
    ipa: 'θɹi',
    target: 'θ',
    at: 'start' as const,
    heard: 't',
    confirmed: false,
  }
  const said = run([
    { type: 'heard', id: 'a', text: 'hello' },
    { type: 'sent', conversationId: 'c', requestId: 'r1', messageId: 1 },
    { type: 'done', requestId: 'r1', conversationId: 'c', text: 'Hi', cards: [] },
    { type: 'heard', id: 'b', text: 'tree', findings: [finding] },
    { type: 'sent', conversationId: 'c', requestId: 'r2', messageId: 3 },
    { type: 'done', requestId: 'r2', conversationId: 'c', text: 'A tree?', cards: [] },
  ])

  it('keeps the stored id of each learner message and its findings', () => {
    expect(said.messages.map((m) => m.serverId)).toEqual([1, undefined, 3, undefined])
    expect(said.messages[2]!.findings).toEqual([finding])
    const answered = run(
      [{ type: 'findings', id: 'b', findings: [{ ...finding, confirmed: true }] }],
      said,
    )
    expect(answered.messages[2]!.findings![0]!.confirmed).toBe(true)
  })

  it('puts the correction in place of the message and what answered it', () => {
    const s = run(
      [
        { type: 'heard', id: 'c', text: 'three', replaces: 'b', edited: true },
        { type: 'sent', conversationId: 'c', requestId: 'r3', messageId: 5 },
      ],
      said,
    )
    expect(s.messages.map((m) => m.text)).toEqual(['hello', 'Hi', 'three', ''])
    expect(s.messages[2]).toMatchObject({ edited: true, serverId: 5 })
    expect(s.messages[2]!.findings).toBeUndefined()
  })
})

describe('grammar feedback', () => {
  const feedback = {
    corrected: 'I went home',
    alreadyCorrect: false,
    reasons: [{ before: 'go', after: 'went', reason: 'Past tense.' }],
    rewrites: [],
    fallback: false,
  }

  it('goes from checking to the feedback on that message only', () => {
    let s = run([
      { type: 'heard', id: 'a', text: 'I go home' },
      { type: 'heard', id: 'b', text: 'and sleep' },
      { type: 'grammar', id: 'a', status: 'checking' },
    ])
    expect(s.messages.map((m) => m.grammarStatus)).toEqual(['checking', undefined])
    s = run([{ type: 'grammar', id: 'a', feedback }], s)
    expect(s.messages[0]).toMatchObject({ grammar: feedback })
    expect(s.messages[0]!.grammarStatus).toBeUndefined()
    expect(s.messages[1]!.grammar).toBeUndefined()
  })

  it('says when the check failed, and a retry clears it', () => {
    let s = run([
      { type: 'heard', id: 'a', text: 'I go home' },
      { type: 'grammar', id: 'a', status: 'failed', code: 'QUOTA' },
    ])
    expect(s.messages[0]).toMatchObject({ grammarStatus: 'failed', grammarError: 'QUOTA' })
    s = run([{ type: 'grammar', id: 'a', status: 'checking' }], s)
    expect(s.messages[0]!.grammarError).toBeUndefined()
  })

  it('ignores a result for a message that was replaced in the meantime', () => {
    const s = run([
      { type: 'heard', id: 'a', text: 'I go home' },
      { type: 'heard', id: 'b', text: 'I went home', replaces: 'a', edited: true },
      { type: 'grammar', id: 'a', feedback },
    ])
    expect(s.messages).toHaveLength(1)
    expect(s.messages[0]!.grammar).toBeUndefined()
  })

  it('keeps stored feedback when a conversation is reopened', () => {
    const s = run([
      {
        type: 'load',
        conversationId: 'c',
        messages: [
          { id: 1, role: 'user', text: 'I go home', createdAt: 1, cards: [], grammar: feedback },
          { id: 2, role: 'assistant', text: 'Nice', createdAt: 2, cards: [] },
        ],
      },
    ])
    expect(s.messages[0]!.grammar).toEqual(feedback)
  })

  it('is worth asking for a sentence, not for a single word', () => {
    expect(worthGrammarCheck('I go home', 'en')).toBe(true)
    expect(worthGrammarCheck('Yes.', 'en')).toBe(false)
    expect(worthGrammarCheck('  okay ', 'en')).toBe(false)
    expect(worthGrammarCheck('我昨天去商店', 'zh')).toBe(true)
    expect(worthGrammarCheck('好', 'zh')).toBe(false)
  })
})
