export interface DiffPart {
  kind: 'same' | 'removed' | 'added'
  text: string
}

/** Words, punctuation and spaces. The segmenter also finds words where none are spaced apart. */
function tokens(text: string, language: string): string[] {
  const segmenter = new Intl.Segmenter(language, { granularity: 'word' })
  return Array.from(segmenter.segment(text), (s) => s.segment)
}

/** Length of the longest common subsequence of every pair of suffixes. */
function commonLengths(a: string[], b: string[]): Uint16Array[] {
  const table = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1))
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      table[i]![j] =
        a[i] === b[j] ? table[i + 1]![j + 1]! + 1 : Math.max(table[i + 1]![j]!, table[i]![j + 1]!)
  return table
}

/**
 * What changed between the writer's text and the corrected text. Computed here rather than taken
 * from the model, so a highlight can never claim a change that did not happen.
 */
export function diffText(before: string, after: string, language: string): DiffPart[] {
  const a = tokens(before, language)
  const b = tokens(after, language)
  let start = 0
  while (start < a.length && start < b.length && a[start] === b[start]) start++
  let end = 0
  while (end < a.length - start && end < b.length - start && a.at(-1 - end) === b.at(-1 - end))
    end++

  const parts: DiffPart[] = []
  let removed = ''
  let added = ''
  let same = a.slice(0, start).join('')
  const flushSame = (): void => {
    if (same) parts.push({ kind: 'same', text: same })
    same = ''
  }
  const flushChange = (): void => {
    if (removed) parts.push({ kind: 'removed', text: removed })
    if (added) parts.push({ kind: 'added', text: added })
    removed = added = ''
  }

  const left = a.slice(start, a.length - end)
  const right = b.slice(start, b.length - end)
  const table = commonLengths(left, right)
  let i = 0
  let j = 0
  while (i < left.length || j < right.length) {
    if (i < left.length && j < right.length && left[i] === right[j]) {
      flushChange()
      same += left[i]
      i++
      j++
    } else if (j >= right.length || (i < left.length && table[i + 1]![j]! >= table[i]![j + 1]!)) {
      flushSame()
      removed += left[i++]
    } else {
      flushSame()
      added += right[j++]
    }
  }
  flushChange()
  same += a.slice(a.length - end).join('')
  flushSame()
  return spaceAfter(parts)
}

/** An inserted or removed word reads better as "a " than as " a": slide the space along. */
function spaceAfter(parts: DiffPart[]): DiffPart[] {
  for (let i = 1; i < parts.length - 1; i++) {
    const [before, change, after] = [parts[i - 1]!, parts[i]!, parts[i + 1]!]
    if (before.kind !== 'same' || after.kind !== 'same') continue
    const space = /^\s+/u.exec(change.text)?.[0]
    if (!space || !after.text.startsWith(space)) continue
    before.text += space
    change.text = change.text.slice(space.length) + space
    after.text = after.text.slice(space.length)
  }
  return parts.filter((p) => p.text)
}
