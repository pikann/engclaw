import { describe, expect, it } from 'vitest'
import { median, wordCount } from './reply-length'
import { EVAL_USER_TURNS, MANDARIN_SYSTEM_PROMPT, PERSONA_VERSION, SYSTEM_PROMPT } from './persona'
import { formatSpeechContext } from './speech-context'
import { showCardTool } from './show-card'
import type { AgentCard, PronunciationFinding, SpeechSummary } from '@engclaw/ipc-contract'
import type { ModelMessage } from 'ai'
import { createModel } from './model'
import { runAgentTurn } from './turn'

describe('reply length helpers', () => {
  it('counts words and takes the median', () => {
    expect(wordCount('  Nice to  meet you. ')).toBe(4)
    expect(median([3, 1, 2])).toBe(2)
    expect(median([1, 2, 3, 10])).toBe(2.5)
    expect(median([])).toBe(0)
  })
})

describe('persona', () => {
  it('is versioned and states the short-reply contract', () => {
    expect(PERSONA_VERSION).toBeGreaterThanOrEqual(1)
    expect(SYSTEM_PROMPT).toMatch(/Keep replies short: 1-2 sentences/)
    expect(SYSTEM_PROMPT).toMatch(/follow-up question/)
    expect(SYSTEM_PROMPT).toMatch(/up to about 45 words/)
    expect(SYSTEM_PROMPT).toMatch(/never that the learner said it wrong/)
    expect(SYSTEM_PROMPT).not.toMatch(/score is under 85/)
    expect(MANDARIN_SYSTEM_PROMPT).toMatch(/score is under 85/)
    expect(MANDARIN_SYSTEM_PROMPT).not.toMatch(/45 words|English/)
    expect(EVAL_USER_TURNS.length).toBeGreaterThanOrEqual(8)
  })
})

// Live eval: ENGCLAW_EVAL_BASE_URL=https://api.openai.com/v1 ENGCLAW_EVAL_MODEL=gpt-4o-mini ENGCLAW_EVAL_KEY=sk-... bun run test reply-length
const live = process.env['ENGCLAW_EVAL_BASE_URL'] && process.env['ENGCLAW_EVAL_MODEL']
describe.skipIf(!live)(`scripted conversation eval (persona v${PERSONA_VERSION})`, () => {
  const liveModel = () =>
    createModel(
      {
        baseUrl: process.env['ENGCLAW_EVAL_BASE_URL']!,
        model: process.env['ENGCLAW_EVAL_MODEL']!,
        apiKey: process.env['ENGCLAW_EVAL_KEY'] ?? '',
        headers: [],
      },
      (url, init) => fetch(url, init),
    ).model

  const finding: PronunciationFinding = {
    position: 1,
    word: 'think',
    ipa: 'θɪŋk',
    target: 'θ',
    at: 'start',
    heard: 't',
    confirmed: true,
  }
  async function coach(findings: PronunciationFinding[]) {
    const speech: SpeechSummary = {
      v: 2,
      score: 80,
      per: 0.1,
      findings,
      fixes: 1,
      pace: { wpm: 130, pauses: 0, longestPauseSec: 0 },
      intonation: { ending: 'falling', rangeSemitones: 6 },
    }
    const cards: AgentCard[] = []
    const reply = await runAgentTurn({
      model: liveModel(),
      system: SYSTEM_PROMPT,
      messages: [
        { role: 'user', content: `I think it will rain.\n\n${formatSpeechContext(speech)}` },
      ],
      tools: { show_card: showCardTool(cards) },
      signal: new AbortController().signal,
    })
    return { reply, cards }
  }
  const ten = (findings: PronunciationFinding[]) =>
    Promise.all(Array.from({ length: 10 }, () => coach(findings)))
  const talksOfSounds = /pronounc|tongue|teeth|unclear|the sound/i

  it(
    'gives a concrete fix for a confirmed finding in at least 9 of 10 runs',
    { timeout: 300_000 },
    async () => {
      const runs = await ten([finding])
      console.info(runs.map((r) => r.reply))
      const fixed = runs.filter((r) => /think/i.test(r.reply) && /tongue|teeth/i.test(r.reply))
      expect(fixed.length).toBeGreaterThanOrEqual(9)
      expect(median(runs.map((r) => wordCount(r.reply)))).toBeLessThanOrEqual(50)
    },
  )

  it('says nothing of pronunciation on a clean turn', { timeout: 300_000 }, async () => {
    const runs = await ten([])
    expect(runs.filter((r) => talksOfSounds.test(r.reply))).toEqual([])
  })

  it('does not assert an unconfirmed finding', { timeout: 300_000 }, async () => {
    const runs = await ten([{ ...finding, confirmed: false }])
    console.info(runs.map((r) => r.reply))
    expect(runs.filter((r) => /you (said|pronounced)|was unclear|tongue/i.test(r.reply))).toEqual(
      [],
    )
  })

  it('keeps the median reply under 30 words', { timeout: 120_000 }, async () => {
    const { model } = createModel(
      {
        baseUrl: process.env['ENGCLAW_EVAL_BASE_URL']!,
        model: process.env['ENGCLAW_EVAL_MODEL']!,
        apiKey: process.env['ENGCLAW_EVAL_KEY'] ?? '',
        headers: [],
      },
      (url, init) => fetch(url, init),
    )
    const messages: ModelMessage[] = []
    const counts: number[] = []
    for (const turn of EVAL_USER_TURNS) {
      messages.push({ role: 'user', content: turn })
      const reply = await runAgentTurn({
        model,
        system: SYSTEM_PROMPT,
        messages: [...messages],
        tools: {},
        signal: new AbortController().signal,
      })
      messages.push({ role: 'assistant', content: reply })
      counts.push(wordCount(reply))
    }
    console.info('reply word counts', counts)
    expect(median(counts)).toBeLessThan(30)
  })
})
