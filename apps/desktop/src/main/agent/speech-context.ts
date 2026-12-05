import type { PronunciationFinding, SpeechSummary } from '@engclaw/ipc-contract'
import { SOUNDS } from '@engclaw/game'
import { resources } from '@engclaw/i18n'

/** Hard ceiling on what one turn's analysis may add to the prompt (≈4 characters per token). */
export const SPEECH_CONTEXT_TOKEN_BUDGET = 350
export const approxTokens = (s: string) => Math.ceil(s.length / 4)

interface Guide {
  pronunciation: { englishSounds: Record<string, string> }
  englishGuide: { dzhTip: string }
}

/** How to make a sound, in English like the conversation: the pronunciation guide's own words. */
export function articulationTip(sound: string): string | undefined {
  const guide = resources['en']!.guide as unknown as Guide
  return sound === 'dʒ' ? guide.englishGuide.dzhTip : guide.pronunciation.englishSounds[sound]
}

/** Up to two everyday words with the sound, other than the one being worked on. */
export const exampleWords = (sound: string, word: string): string[] =>
  (SOUNDS.find((s) => s.phone === sound)?.words ?? [])
    .filter((w) => w.toLowerCase() !== word.toLowerCase())
    .slice(0, 2)

/** The correct pronunciation comes first and what was heard last, so the model teaches the former. */
function describe(f: PronunciationFinding): string {
  const say = `fix "${f.word}": say /${f.ipa}/.`
  if (f.certainty === 'none')
    return [
      say,
      f.heardWord ? `The app first heard "${f.heardWord}".` : '',
      '(corrected: the learner meant this word; no sound stood out, so help them say it and claim no wrong sound)',
    ]
      .filter(Boolean)
      .join(' ')
  const tip = articulationTip(f.target)
  const like = exampleWords(f.target, f.word)
  return [
    say,
    `Target sound /${f.target}/ at the ${f.at}${tip ? `: ${tip}` : '.'}`,
    like.length ? `Like ${like.map((w) => `"${w}"`).join(', ')}.` : '',
    f.heardWord
      ? `It sounded like "${f.heardWord}"${f.heard ? `, with /${f.heard}/` : ''}.`
      : f.heard
        ? `It sounded like /${f.heard}/.`
        : 'It seemed to be missing.',
    f.certainty === 'possible'
      ? '(corrected: the learner meant this word; the sound is a guess, say it "may" need work)'
      : f.confirmed
        ? '(confirmed: the learner meant this word)'
        : '(unconfirmed: possibly misheard, only ask whether they meant it)',
  ]
    .filter(Boolean)
    .join(' ')
}

/**
 * Renders the summary as the tagged block appended to the learner's message. Findings are dropped
 * from the least serious end if the budget would be exceeded.
 */
export function formatSpeechContext(s: SpeechSummary): string {
  const render = (n: number): string =>
    [
      `[speech analysis v${s.v}, from the learner's voice, not typed]`,
      `score ${Math.round(s.score)}/100, sound errors ${Math.round(s.per * 100)}%` +
        (s.wer === undefined ? '' : `, word errors ${Math.round(s.wer * 100)}%`),
      ...(n
        ? [...s.findings.slice(0, n).map(describe), `work on at most ${s.fixes} of these`]
        : ['no sound stands out']),
      `pace ${s.pace.wpm} wpm, ${s.pace.pauses} pauses (longest ${s.pace.longestPauseSec}s)`,
      `intonation ${s.intonation.ending} at the end, pitch range ${s.intonation.rangeSemitones} semitones`,
      '[end speech analysis]',
    ].join('\n')
  for (let n = s.findings.length; n > 0; n--) {
    const text = render(n)
    if (approxTokens(text) <= SPEECH_CONTEXT_TOKEN_BUDGET) return text
  }
  return render(0)
}

/** How many learner turns in a row may push the same word. */
export const MAX_PUSHES = 2

const key = (f: PronunciationFinding) => f.word.toLowerCase()

/** Leaves out words that were already pushed in each of the last `MAX_PUSHES` learner turns. */
export function freshFindings(
  summary: SpeechSummary,
  earlier: readonly (readonly PronunciationFinding[])[],
): SpeechSummary {
  const recent = earlier.slice(-MAX_PUSHES)
  if (recent.length < MAX_PUSHES) return summary
  return {
    ...summary,
    findings: summary.findings.filter(
      (f) => !recent.every((turn) => turn.some((g) => key(g) === key(f))),
    ),
  }
}

/**
 * The short reminder kept on the learner's previous turn, so a second try can be praised or
 * helped. `latest` is the new turn, when it was spoken.
 */
export function earlierNote(
  previous: readonly PronunciationFinding[],
  latest?: { words: readonly string[]; summary: SpeechSummary },
): string {
  // A word with no sound to name leaves nothing to follow up.
  const parts = previous
    .filter((f) => f.target)
    .map((f) => {
      const again =
        latest?.words.includes(key(f)) && !latest.summary.findings.some((g) => key(g) === key(f))
      return (
        `"${f.word}" ${f.certainty ? 'may have had' : 'had'} an unclear /${f.target}/ ` +
        `(${f.confirmed ? 'confirmed' : 'unconfirmed'})` +
        (again ? ', and the sound came through this time' : '')
      )
    })
  return parts.length ? `[earlier speech note: ${parts.join('; ')}]` : ''
}
