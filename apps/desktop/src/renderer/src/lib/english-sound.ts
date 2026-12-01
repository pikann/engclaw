export interface EnglishSound {
  ipa: string
  example: string
}

/** Typing /dʒ/ (or `d3`) into Read aloud asks about the sound itself, not a word. */
export function englishSound(text: string): EnglishSound | null {
  const input = text.trim().toLowerCase()
  return ['d3', 'dʒ', '/dʒ/', 'd͡ʒ', '/d͡ʒ/'].includes(input) ? { ipa: 'dʒ', example: 'judge' } : null
}
