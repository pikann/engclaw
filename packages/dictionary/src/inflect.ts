const IRREGULAR: Record<string, string[]> = {
  am: ['be'],
  are: ['be'],
  is: ['be'],
  was: ['be'],
  were: ['be'],
  been: ['be'],
  has: ['have'],
  had: ['have'],
  does: ['do'],
  did: ['do'],
  done: ['do'],
  went: ['go'],
  gone: ['go'],
  made: ['make'],
  said: ['say'],
  saw: ['see'],
  seen: ['see'],
  took: ['take'],
  taken: ['take'],
  came: ['come'],
  got: ['get'],
  gave: ['give'],
  given: ['give'],
  knew: ['know'],
  known: ['know'],
  thought: ['think'],
  found: ['find'],
  told: ['tell'],
  felt: ['feel'],
  left: ['leave'],
  kept: ['keep'],
  held: ['hold'],
  brought: ['bring'],
  bought: ['buy'],
  wrote: ['write'],
  written: ['write'],
  ran: ['run'],
  sat: ['sit'],
  stood: ['stand'],
  spoke: ['speak'],
  spoken: ['speak'],
  ate: ['eat'],
  eaten: ['eat'],
  children: ['child'],
  men: ['man'],
  women: ['woman'],
  people: ['person'],
  feet: ['foot'],
  teeth: ['tooth'],
  mice: ['mouse'],
  better: ['good', 'well'],
  best: ['good', 'well'],
  worse: ['bad'],
  worst: ['bad'],
}

/**
 * Possible dictionary forms of an inflected English word, most likely first. Guesses only: a caller
 * keeps those that are real headwords.
 */
export function englishBaseForms(word: string): string[] {
  const out = [...(IRREGULAR[word] ?? [])]
  const strip = (suffix: string, ...endings: string[]) => {
    if (!word.endsWith(suffix) || word.length - suffix.length < 2) return
    const stem = word.slice(0, -suffix.length)
    for (const ending of endings) out.push(stem + ending)
  }
  /** `running` → `run`: drop the doubled final consonant. */
  const undouble = (suffix: string) => {
    const stem = word.slice(0, -suffix.length)
    if (word.endsWith(suffix) && /([b-df-hj-np-tv-z])\1$/.test(stem) && stem.length > 2)
      out.push(stem.slice(0, -1))
  }
  strip("'s", '')
  strip('ies', 'y', 'ie')
  strip('ves', 'f', 'fe')
  strip('es', '', 'e')
  strip('s', '')
  strip('ied', 'y')
  undouble('ed')
  strip('ed', 'e', '')
  undouble('ing')
  strip('ying', 'ie')
  strip('ing', '', 'e')
  strip('ier', 'y')
  strip('iest', 'y')
  undouble('er')
  strip('er', '', 'e')
  undouble('est')
  strip('est', '', 'e')
  return [...new Set(out)].filter((form) => form !== word)
}
