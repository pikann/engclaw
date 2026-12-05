import type { InferenceResult, PronunciationResult, SpeechSummary } from '@engclaw/ipc-contract'
import { buildSpeechSummary, type SummaryOptions } from './speech-summary'

/** Why a spoken message went out without pronunciation analysis. */
export type CheckProblem = 'models' | 'failed' | null

export interface PronunciationCheck {
  speech?: SpeechSummary
  /** The analysis behind `speech`, for what stays on this device. */
  result?: PronunciationResult
  problem: CheckProblem
}

/** The analysis never holds a turn back: every outcome is something the turn can go out with. */
export async function checkPronunciation(
  analyze: () => Promise<InferenceResult<PronunciationResult>>,
  options: SummaryOptions,
): Promise<PronunciationCheck> {
  try {
    const res = await analyze()
    if (!res.ok) return { problem: res.code === 'MODEL_MISSING' ? 'models' : 'failed' }
    return { speech: buildSpeechSummary(res.value, options), result: res.value, problem: null }
  } catch {
    return { problem: 'failed' }
  }
}

let failureTold = false

/** True for the first failure since the app started; later ones stay quiet. */
export function tellFailureOnce(): boolean {
  if (failureTold) return false
  failureTold = true
  return true
}
