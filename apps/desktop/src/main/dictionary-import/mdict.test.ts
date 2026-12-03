import Database from 'better-sqlite3'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { lookupSource, readResource } from '@engclaw/dictionary'
import { mdict, zip, type MdictFixture } from './fixtures'
import { lzoDecompress } from './lzo'
import { STYLE_RESOURCE } from './mdict'
import { inspectImport, stageFiles, writeImport } from './pipeline'

const ENTRIES: MdictFixture['entries'] = [
  ['aqua', '@@@LINK=water\r\n'],
  ['eau', '@@@LINK=aqua\r\n'],
  ['lost', '@@@LINK=nowhere\r\n'],
  [
    'water',
    '<link rel="stylesheet" href="x.css"><b onclick="x()">nước</b>' +
      '<a href="entry://fire">lửa</a><img src="/img/Drop.png"><script>x</script>',
  ],
]

let dir: string
beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'engclaw-mdict-'))))
afterEach(() => rmSync(dir, { recursive: true, force: true }))

async function run(files: Record<string, Buffer>, pick = 'tiny.mdx') {
  for (const [name, data] of Object.entries(files)) writeFileSync(join(dir, name), data)
  const work = join(dir, 'work')
  const staged = await stageFiles([join(dir, pick)], work)
  const preview = await inspectImport(staged, work)
  const output = join(dir, 'out.dict.sqlite')
  const choice = { name: preview.name, learningLanguage: 'en' as const, targetLanguage: 'vi' }
  await writeImport(staged, work, output, choice, (p) => new Database(p))
  return { preview, db: new Database(output, { readonly: true }) }
}

const find = (db: Database.Database, word: string) =>
  lookupSource(db, 'en', word).map((h) => h.content)
const ARTICLE = '<b>nước</b><a data-word="fire">lửa</a><img data-res="img/drop.png">'

describe('MDict import', () => {
  it('reads articles, follows entry links and keeps resources and styles', async () => {
    const { preview, db } = await run({
      'tiny.mdx': mdict({ entries: ENTRIES, header: { Title: 'My MDict' } }),
      'tiny.mdd': mdict({
        resources: true,
        entries: [
          ['\\img\\Drop.png', Buffer.from('png')],
          ['\\tiny.css', Buffer.from('b{color:red}@import "http://x.test/a.css";')],
          ['\\evil.js', Buffer.from('alert(1)')],
        ],
      }),
      'other.mdd': mdict({ resources: true, entries: [['\\other.png', Buffer.from('no')]] }),
    })
    expect(preview).toMatchObject({ format: 'mdict', name: 'My MDict', entries: 4 })
    for (const word of ['water', 'aqua', 'eau']) expect(find(db, word)).toEqual([ARTICLE])
    expect(find(db, 'lost')).toEqual([])
    expect(Buffer.from(readResource(db, 'img/drop.png')!).toString()).toBe('png')
    expect(Buffer.from(readResource(db, STYLE_RESOURCE)!).toString().trim()).toBe('b{color:red}')
    expect(readResource(db, 'evil.js')).toBeNull()
    expect(readResource(db, 'other.png')).toBeNull()
    db.close()
  })

  it.each<[string, Partial<MdictFixture>]>([
    ['engine 1.2', { version: '1.2' }],
    ['stored blocks', { compression: 0 }],
    ['LZO blocks', { compression: 1 }],
    ['UTF-16 text', { header: { Encoding: 'UTF-16' } }],
  ])('reads %s', async (_label, variant) => {
    const { db } = await run({ 'tiny.mdx': mdict({ entries: ENTRIES, ...variant }) })
    expect(find(db, 'aqua')).toEqual([ARTICLE])
    db.close()
  })

  it('reads GBK text', async () => {
    const gbk = Buffer.from([0xc4, 0xe3, 0xba, 0xc3, 0])
    const { db } = await run({
      'tiny.mdx': mdict({ entries: [['hello', gbk]], header: { Encoding: 'GBK' } }),
    })
    expect(find(db, 'hello')).toEqual(['你好'])
    db.close()
  })

  it('expands a compact style sheet', async () => {
    const { db } = await run({
      'tiny.mdx': mdict({
        entries: [['cat', '`1`animal`2`pet']],
        header: { StyleSheet: '1\n<b>\n</b>\n2\n<i>\n</i>' },
      }),
    })
    expect(find(db, 'cat')).toEqual(['<b>animal</b><i>pet</i>'])
    db.close()
  })

  it('imports from a zip archive', async () => {
    const { db } = await run(
      { 'tiny.zip': zip({ 'a/tiny.mdx': mdict({ entries: ENTRIES }) }) },
      'tiny.zip',
    )
    expect(find(db, 'water')).toEqual([ARTICLE])
    db.close()
  })

  it.each(['1', '2', 'Yes'])('refuses a file marked Encrypted="%s"', async (flag) => {
    await expect(
      run({ 'tiny.mdx': mdict({ entries: ENTRIES, header: { Encrypted: flag } }) }),
    ).rejects.toMatchObject({ code: 'protected' })
  })

  it('refuses a newer engine and damaged files', async () => {
    const good = mdict({ entries: ENTRIES })
    await expect(
      run({ 'tiny.mdx': mdict({ entries: ENTRIES, header: { GeneratedByEngineVersion: '3.0' } }) }),
    ).rejects.toMatchObject({ code: 'unsupported' })
    await expect(run({ 'tiny.mdx': good.subarray(0, good.length - 20) })).rejects.toMatchObject({
      code: 'invalid',
    })
    await expect(run({ 'tiny.mdx': Buffer.from('plain text') })).rejects.toMatchObject({
      code: 'invalid',
    })
  })
})

describe('lzoDecompress', () => {
  const run = (bytes: number[], size: number) => lzoDecompress(Buffer.from(bytes), size).toString()
  const end = [0x11, 0, 0]
  const abcd = [...Buffer.from('abcd')]

  it('copies short, middle and long matches', () => {
    // 4 literals, then a 4-byte match at distance 4 (M2).
    expect(run([21, ...abcd, 0x6c, 0x00, ...end], 8)).toBe('abcdabcd')
    // A 10-byte overlapping match at distance 1 (M3).
    expect(run([18, 0x61, 0x28, 0x00, 0x00, ...end], 11)).toBe('a'.repeat(11))
    // A match that ends with literals, then a 2-byte match using them.
    expect(run([21, ...abcd, 0x6d, 0x00, 0x78, 0x00, 0x00, ...end], 11)).toBe('abcdabcdxxx')
  })

  it('refuses a stream that overruns or ends early', () => {
    expect(() => run([21, ...abcd, 0x6c, 0x05, ...end], 8)).toThrow()
    expect(() => run([21, ...abcd], 4)).toThrow()
    expect(() => run([21, ...abcd, ...end], 9)).toThrow()
  })
})
