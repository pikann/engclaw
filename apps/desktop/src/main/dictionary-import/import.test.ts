import Database from 'better-sqlite3'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { lookupSource, readResource, readSourceMeta } from '@engclaw/dictionary'
import { LIMITS, guessTargetLanguage } from './common'
import { starDict, tar, zip } from './fixtures'
import { importedId, inspectImport, stageFiles, writeImport, type ImportChoice } from './pipeline'

const ENTRIES: [string, string][] = [
  ['water', 'nước uống'],
  ['fire', 'ngọn lửa đỏ'],
]
const choice: ImportChoice = { name: 'Tiny', learningLanguage: 'en', targetLanguage: 'vi' }

let dir: string
beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'engclaw-import-'))))
afterEach(() => rmSync(dir, { recursive: true, force: true }))

function put(files: Record<string, Buffer>, folder = 'source'): string {
  const root = join(dir, folder)
  for (const [name, data] of Object.entries(files)) {
    mkdirSync(join(root, name, '..'), { recursive: true })
    writeFileSync(join(root, name), data)
  }
  return root
}

async function run(paths: string[], limits = LIMITS) {
  const work = join(dir, 'work')
  const files = await stageFiles(paths, work, limits)
  const preview = await inspectImport(files, work, limits)
  const output = join(dir, 'out.dict.sqlite')
  await writeImport(files, work, output, choice, (p) => new Database(p), undefined, limits)
  return { preview, db: new Database(output, { readonly: true }), work }
}

const article = (db: Database.Database, word: string) =>
  lookupSource(db, 'en', word).map((h) => h.content)

describe('StarDict import', () => {
  it('reads the files beside a picked .ifo, with synonyms and a compressed .dict', async () => {
    const root = put(starDict({ entries: ENTRIES, synonyms: [['aqua', 0]], compress: true }))
    const { preview, db } = await run([join(root, 'tiny.ifo')])
    expect(preview).toMatchObject({
      format: 'stardict',
      name: 'Tiny',
      entries: 2,
      learningLanguage: 'en',
      targetLanguage: 'vi',
    })
    expect(article(db, 'aqua')).toEqual(['nước uống'])
    expect(article(db, 'fires')).toEqual(['ngọn lửa đỏ'])
    expect(readSourceMeta(db)).toMatchObject({ origin: 'imported', contentFormat: 'text' })
    db.close()
  })

  it('sanitises HTML articles and keeps the pictures in res/', async () => {
    const root = put({
      ...starDict({
        type: 'h',
        entries: [['cat', '<b onclick="x()">cat</b><script>x</script><img src="cat.png">']],
      }),
      'res/cat.png': Buffer.from('png'),
    })
    const { db } = await run([join(root, 'tiny.idx')])
    expect(article(db, 'cat')).toEqual(['<b>cat</b><img data-res="cat.png">'])
    expect(Buffer.from(readResource(db, 'cat.png')!).toString()).toBe('png')
    db.close()
  })

  it.each([
    ['tiny.zip', () => zip(prefixed(starDict({ entries: ENTRIES })))],
    ['tiny.tar', () => tar(prefixed(starDict({ entries: ENTRIES })))],
  ])('imports from %s', async (name, build) => {
    const root = put({ [name]: build() })
    const { db } = await run([join(root, name)])
    expect(article(db, 'water')).toEqual(['nước uống'])
    db.close()
  })

  it.each(['tiny.tar.bz2', 'tiny.tar.xz'])('imports from %s', async (name) => {
    const path = fileURLToPath(new URL(`./test-data/${name}`, import.meta.url))
    const { db } = await run([path])
    expect(article(db, 'water')).toEqual(['nước'])
    db.close()
  })

  it('writes nothing outside the work folder, whatever the archive names say', async () => {
    const files = starDict({ entries: ENTRIES })
    const root = put({
      'evil.zip': zip({ '../../escaped.ifo': files['tiny.ifo']!, '/abs.idx': files['tiny.idx']! }),
    })
    const work = join(dir, 'work')
    const staged = await stageFiles([join(root, 'evil.zip')], work)
    expect(staged.every((f) => f.path.startsWith(work))).toBe(true)
    expect(staged.map((f) => f.name)).toEqual(['abs.idx'])
    expect(existsSync(join(dir, 'escaped.ifo'))).toBe(false)
    expect(readdirSync(dir).sort()).toEqual(['source', 'work'])
  })

  it('refuses a password protected archive', async () => {
    const root = put({ 'locked.zip': zip(starDict({ entries: ENTRIES }), 1) })
    await expect(run([join(root, 'locked.zip')])).rejects.toMatchObject({ code: 'protected' })
  })

  it('stops at the size limits', async () => {
    const root = put({ 'big.zip': zip(starDict({ entries: [['a', 'x'.repeat(100_000)]] })) })
    await expect(
      run([join(root, 'big.zip')], { ...LIMITS, totalBytes: 10_000 }),
    ).rejects.toMatchObject({ code: 'too-large' })
    const plain = put(starDict({ entries: ENTRIES }), 'plain')
    await expect(run([join(plain, 'tiny.ifo')], { ...LIMITS, entries: 1 })).rejects.toMatchObject({
      code: 'too-large',
    })
  })

  it('refuses damaged files and leaves no output behind', async () => {
    const files = starDict({ entries: ENTRIES })
    const root = put({ ...files, 'tiny.idx': files['tiny.idx']!.subarray(0, 9) })
    await expect(run([join(root, 'tiny.ifo')])).rejects.toMatchObject({ code: 'invalid' })
    expect(existsSync(join(dir, 'out.dict.sqlite'))).toBe(false)
    const lonely = put({ 'tiny.ifo': files['tiny.ifo']! }, 'lonely')
    await expect(run([join(lonely, 'tiny.ifo')])).rejects.toMatchObject({ code: 'invalid' })
    const other = put({ 'notes.txt': Buffer.from('hello') }, 'other')
    await expect(run([join(other, 'notes.txt')])).rejects.toMatchObject({ code: 'unsupported' })
  })

  it('takes only the picked format when other dictionaries share the name', async () => {
    const root = put({
      ...starDict({ entries: ENTRIES }),
      'tiny.mobi': Buffer.from('x'),
      'tiny.mdx': Buffer.from('x'),
      'tiny.mdd': Buffer.from('x'),
    })
    const names = async (pick: string) =>
      (await stageFiles([join(root, pick)], join(dir, 'work'))).map((f) => f.name).sort()
    expect(await names('tiny.ifo')).toEqual(['tiny.dict', 'tiny.idx', 'tiny.ifo'])
    expect(await names('tiny.mdx')).toEqual(['tiny.mdd', 'tiny.mdx'])
    expect(await names('tiny.mobi')).toEqual(['tiny.mobi'])
  })

  it('gives the same dictionary the same id', () => {
    expect(importedId(choice)).toBe(importedId({ ...choice, name: ' tiny ' }))
    expect(importedId(choice)).not.toBe(importedId({ ...choice, targetLanguage: 'fr' }))
    expect(importedId(choice)).toMatch(/^imp-[0-9a-f]{16}$/)
  })

  it('guesses the language the articles are written in', () => {
    expect(guessTargetLanguage('<b>cat</b> con mèo nhỏ được nuôi')).toBe('vi')
    expect(guessTargetLanguage('кошка домашняя')).toBe('ru')
    expect(guessTargetLanguage('a small animal')).toBe('en')
    expect(guessTargetLanguage('ねこ 猫')).toBe('ja')
  })
})

const prefixed = (files: Record<string, Buffer>) =>
  Object.fromEntries(Object.entries(files).map(([n, d]) => [`Tiny dictionary/${n}`, d]))
