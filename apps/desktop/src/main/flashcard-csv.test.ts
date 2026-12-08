import { describe, expect, it } from 'vitest'
import {
  CSV_MAX_ROWS,
  CsvError,
  cardsToCsv,
  csvToCards,
  exportProblem,
  fileNameForSet,
  guard,
  joinList,
  parseCsv,
  setNameFromFile,
  splitList,
  unguard,
} from './flashcard-csv'

const card = (over: Partial<Parameters<typeof cardsToCsv>[0][number]> = {}) => ({
  text: 'resilient',
  kind: 'word' as const,
  language: 'en',
  meaning: null,
  ipa: null,
  note: null,
  examples: [],
  ...over,
})

const code = (fn: () => unknown): string | undefined => {
  try {
    fn()
  } catch (e) {
    return e instanceof CsvError ? e.code : String(e)
  }
  return undefined
}

describe('cardsToCsv', () => {
  it('writes a BOM, a header and CRLF rows', () => {
    const csv = cardsToCsv([card({ meaning: 'able to recover' })])
    expect(
      csv.startsWith(
        '\uFEFFtext,kind,language,meaning,ipa,note,examples,example_translations,example_notes,example_highlights\r\n',
      ),
    ).toBe(true)
    expect(csv.endsWith('resilient,word,en,able to recover,,,,,,\r\n')).toBe(true)
  })

  it('never writes review state or ids', () => {
    const csv = cardsToCsv([
      {
        ...card(),
        id: 7,
        ease: 2.5,
        interval: 30,
        repetitions: 4,
        due: 123,
        lastReviewedAt: 99,
      } as never,
    ])
    expect(csv).not.toMatch(/ease|interval|repetitions|due|reviewed|2\.5|\b30\b|\b123\b/u)
    expect(parseCsv(csv)[0]).not.toContain('id')
  })

  it('guards cells a spreadsheet would run as formulas', () => {
    const csv = cardsToCsv([
      card({ text: '=HYPERLINK("http://x","y")', meaning: '+1', note: '@a' }),
    ])
    expect(csv).toContain(`"'=HYPERLINK(""http://x"",""y"")"`)
    expect(csv).toContain("'+1")
    expect(csv).toContain("'@a")
  })
})

describe('exportProblem', () => {
  it('refuses a set the importer could not read back', () => {
    const one = cardsToCsv([card()])
    expect(exportProblem(1, one)).toBeNull()
    expect(exportProblem(CSV_MAX_ROWS + 1, one)).toBe('TOO_MANY_ROWS')
    expect(exportProblem(1, 'x'.repeat(5 * 1024 * 1024 + 1))).toBe('TOO_LARGE')
  })
})

describe('round trip', () => {
  it('keeps every field, special characters and examples', () => {
    const cards = [
      card({
        text: 'walk me through',
        kind: 'phrase',
        meaning: 'explain, step by step; "slowly"',
        ipa: '/wɔːk/',
        note: 'line one\nline two',
        examples: [
          {
            text: 'A | B, with a pipe',
            translation: 'Dịch | một',
            note: 'informal',
            highlight: 'A | B',
            source: 'ai',
          },
          { text: 'Back\\slash 🙂', translation: null, source: 'user' },
        ],
      }),
      card({ text: '你好', kind: 'word', language: 'zh', meaning: 'xin chào' }),
      card({ text: '=SUM(A1)', kind: 'idiom', note: "'tis kept" }),
      card({ text: '-ish', meaning: '-1' }),
    ]
    const back = csvToCards(cardsToCsv(cards), 'en')
    expect(back.skipped).toEqual([])
    expect(back.cards).toEqual([
      {
        text: 'walk me through',
        kind: 'phrase',
        language: 'en',
        meaning: 'explain, step by step; "slowly"',
        ipa: '/wɔːk/',
        note: 'line one\nline two',
        examples: [
          {
            text: 'A | B, with a pipe',
            translation: 'Dịch | một',
            note: 'informal',
            highlight: 'A | B',
            source: 'user',
          },
          { text: 'Back\\slash 🙂', translation: null, source: 'user' },
        ],
      },
      {
        text: '你好',
        kind: 'word',
        language: 'zh',
        meaning: 'xin chào',
        ipa: null,
        note: null,
        examples: [],
      },
      {
        text: '=SUM(A1)',
        kind: 'idiom',
        language: 'en',
        meaning: null,
        ipa: null,
        note: "'tis kept",
        examples: [],
      },
      {
        text: '-ish',
        kind: 'word',
        language: 'en',
        meaning: '-1',
        ipa: null,
        note: null,
        examples: [],
      },
    ])
  })
})

describe('csvToCards', () => {
  it('reads a hand-made file with only a text column', () => {
    const res = csvToCards('Text\nhello\nbreak the ice\n', 'en')
    expect(res.cards.map((c) => [c.text, c.kind, c.language])).toEqual([
      ['hello', 'word', 'en'],
      ['break the ice', 'phrase', 'en'],
    ])
  })

  it('uses the learning language when the column is empty', () => {
    expect(csvToCards('text\nxin chào', 'vi').cards[0]?.language).toBe('vi')
  })

  it('reads a file Excel saved: BOM, semicolons, columns in another order, extra columns', () => {
    const csv = '\uFEFFMeaning;Text;Kind;Extra\r\n"a; b";hello;word;x\r\n'
    const res = csvToCards(csv, 'en')
    expect(res.cards).toEqual([
      expect.objectContaining({ text: 'hello', kind: 'word', meaning: 'a; b' }),
    ])
  })

  it('merges repeated rows and skips bad ones with their row numbers', () => {
    const csv = [
      'text,kind,language',
      'hello,word,en',
      ',word,en',
      'Hello,word,en',
      'hi,noun,en',
      'hey,word,not a language',
      'x'.repeat(121) + ',word,en',
    ].join('\n')
    const res = csvToCards(csv, 'en')
    expect(res.cards.map((c) => c.text)).toEqual(['hello'])
    expect(res.duplicates).toBe(1)
    expect(res.skipped).toEqual([
      { row: 3, reason: 'NO_TEXT' },
      { row: 5, reason: 'BAD_KIND' },
      { row: 6, reason: 'BAD_LANGUAGE' },
      { row: 7, reason: 'TEXT_TOO_LONG' },
    ])
  })

  it('refuses files it cannot use', () => {
    expect(code(() => csvToCards('', 'en'))).toBe('EMPTY')
    expect(code(() => csvToCards('\uFEFF\r\n\r\n', 'en'))).toBe('EMPTY')
    expect(code(() => csvToCards('text\n', 'en'))).toBe('EMPTY')
    expect(code(() => csvToCards('word,meaning\nhello,hi', 'en'))).toBe('NO_TEXT_COLUMN')
    expect(code(() => csvToCards('text\nhi\u0000', 'en'))).toBe('NOT_TEXT')
    expect(code(() => csvToCards('text\n' + 'a\n'.repeat(CSV_MAX_ROWS + 1), 'en'))).toBe(
      'TOO_MANY_ROWS',
    )
    expect(code(() => csvToCards('text\n' + 'x'.repeat(5 * 1024 * 1024), 'en'))).toBe('TOO_LARGE')
  })
})

describe('cells and lists', () => {
  it('guard and unguard are inverse, and leave ordinary text alone', () => {
    for (const s of ['=1', '+a', '-b', '@c', '\tx', 'plain', "'tis", "'", "'=foo", "''+1", "'@"])
      expect(unguard(guard(s))).toBe(s)
    expect(guard('plain')).toBe('plain')
    expect(unguard("'tis")).toBe("'tis")
  })

  it('joins and splits lists with escapes', () => {
    const items = ['a|b', 'c\\d', '', 'e']
    expect(splitList(joinList(items))).toEqual(items)
  })

  it('parses quoted cells with separators, quotes and line breaks', () => {
    expect(parseCsv('a,b\r\n"x, ""y""","1\n2"\r\n')).toEqual([
      ['a', 'b'],
      ['x, "y"', '1\n2'],
    ])
  })
})

describe('names', () => {
  it('takes a set name from a file name', () => {
    expect(setNameFromFile('/home/me/Job interview.csv')).toBe('Job interview')
    expect(setNameFromFile('C:\\x\\Từ vựng.CSV')).toBe('Từ vựng')
  })

  it('makes a safe file name from a set name', () => {
    expect(fileNameForSet('Work: a/b?')).toBe('Work a b.csv')
    expect(fileNameForSet('..')).toBe('flashcards.csv')
  })
})
