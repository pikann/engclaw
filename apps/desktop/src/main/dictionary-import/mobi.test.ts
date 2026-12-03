import Database from 'better-sqlite3'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { lookupSource, readResource } from '@engclaw/dictionary'
import { mobi, type MobiFixture } from './fixtures'
import { applyInflection } from './mobi'
import { palmDoc } from './mobi-compression'
import { inspectImport, stageFiles, writeImport } from './pipeline'

/** "append s", and "replace the whole word with went". */
const PLURAL = Buffer.from([2, 0x73])
const WENT = Buffer.from([3, 0x6f, 0x67, 2, 0x74, 0x6e, 0x65, 0x77])

const ENTRIES: MobiFixture['entries'] = [
  ['cat', '<b>cat</b> con mèo<br><img recindex="00001"><mbp:pagebreak/>', [PLURAL]],
  ['go', '<b>go</b> đi~<script>x</script>', [WENT]],
  ['walk', '<b>walk</b> đi bộ <a filepos=0000000000>cat</a>'],
]

let dir: string
beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'engclaw-mobi-'))))
afterEach(() => rmSync(dir, { recursive: true, force: true }))

async function run(fixture: MobiFixture, name = 'tiny.mobi') {
  writeFileSync(join(dir, name), mobi(fixture))
  const work = join(dir, 'work')
  const staged = await stageFiles([join(dir, name)], work)
  const preview = await inspectImport(staged, work)
  const output = join(dir, 'out.dict.sqlite')
  const choice = { name: preview.name, learningLanguage: 'en' as const, targetLanguage: 'vi' }
  await writeImport(staged, work, output, choice, (p) => new Database(p))
  return { preview, db: new Database(output, { readonly: true }) }
}

const find = (db: Database.Database, word: string) =>
  lookupSource(db, 'en', word).map((h) => `${h.word}/${h.match}`)

describe('Kindle import', () => {
  it('reads headwords, inflections, pictures and links', async () => {
    const png = Buffer.from('\x89PNG....', 'latin1')
    const { preview, db } = await run(
      { entries: ENTRIES, images: [png], languages: ['en-gb', 'vi'] },
      'tiny.prc',
    )
    expect(preview).toMatchObject({
      format: 'mobi',
      name: 'Tiny Kindle',
      entries: 3,
      learningLanguage: 'en',
      targetLanguage: 'vi',
    })
    expect(find(db, 'cats')).toEqual(['cat/form'])
    expect(find(db, 'went')).toEqual(['go/form'])
    expect(lookupSource(db, 'en', 'cat')[0]!.content).toBe(
      '<b>cat</b> con mèo<br><img data-res="images/1.png">',
    )
    expect(lookupSource(db, 'en', 'walk')[0]!.content).toContain('<a data-word="cat">cat</a>')
    expect(lookupSource(db, 'en', 'go')[0]!.content).toBe('<b>go</b> đi~')
    expect(Buffer.from(readResource(db, 'images/1.png')!)).toEqual(png)
    db.close()
  })

  it.each([1, 17480] as const)('reads text compression %i', async (compression) => {
    const { db } = await run({ entries: ENTRIES, compression })
    // The HUFF/CDIC fixture spells `<br>` with a nested phrase.
    expect(lookupSource(db, 'en', 'go')[0]!.content).toBe(
      compression === 1 ? '<b>go</b> đi~' : '<b>go</b> đi<br>',
    )
    db.close()
  })

  it('reads CP1252 books', async () => {
    const { db } = await run({ entries: [['café', '<b>café</b> crème']], codepage: 1252 })
    expect(lookupSource(db, 'en', 'café')[0]!.content).toBe('<b>café</b> crème')
    db.close()
  })

  it('refuses a protected book and one that is not a dictionary', async () => {
    await expect(run({ entries: ENTRIES, encryption: 2 })).rejects.toMatchObject({
      code: 'protected',
    })
    await expect(run({ entries: ENTRIES, dictionary: false })).rejects.toMatchObject({
      code: 'not-dictionary',
    })
  })

  it('refuses damaged and foreign files', async () => {
    const good = mobi({ entries: ENTRIES })
    writeFileSync(join(dir, 'cut.mobi'), good.subarray(0, 400))
    writeFileSync(join(dir, 'text.mobi'), 'hello'.repeat(40))
    for (const [name, code] of [
      ['cut.mobi', 'invalid'],
      ['text.mobi', 'unsupported'],
    ] as const) {
      const work = join(dir, `work-${name}`)
      const staged = await stageFiles([join(dir, name)], work)
      await expect(inspectImport(staged, work)).rejects.toMatchObject({ code })
    }
  })
})

describe('MOBI pieces', () => {
  it('applies inflection rules and refuses ones that do not fit', () => {
    const apply = (word: string, rule: number[]) =>
      applyInflection(Buffer.from(word), Buffer.from(rule))?.toString() ?? null
    expect(apply('try', [3, 0x79, 2, 0x73, 0x65, 0x69])).toBe('tries')
    expect(apply('acne', [1, 0x6c, 0x27])).toBe("l'acne")
    expect(apply('cat', [3, 0x78])).toBeNull()
  })

  it('expands PalmDOC back references and stops at the limit', () => {
    // "abc", then three bytes from three back.
    const data = Buffer.from([3, 0x61, 0x62, 0x63, 0x80, 0x18])
    expect(palmDoc(data, 100).toString()).toBe('abcabc')
    expect(() => palmDoc(data, 4)).toThrow()
  })
})
