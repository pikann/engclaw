import type { WritingType } from '@engclaw/ipc-contract'

/** The least an answer should have, and the minutes the exam gives it; free writing has neither. */
export const WRITING_TASKS: Record<WritingType, { words: number; minutes: number } | null> = {
  task2: { words: 250, minutes: 40 },
  general_task1: { words: 150, minutes: 20 },
  academic_task1: { words: 150, minutes: 20 },
  free: null,
}

/** Words as an examiner counts them: "full-time", "don't" and "1,000" are one word each. */
export const countWords = (text: string): number =>
  text.match(/[\p{L}\p{M}\p{N}]+(?:['’.,-][\p{L}\p{M}\p{N}]+)*/gu)?.length ?? 0

/** The mean of the four criteria, rounded down to a half band. */
export const overallBand = (bands: number[]): number =>
  Math.floor((bands.reduce((sum, band) => sum + band, 0) / bands.length) * 2) / 2
