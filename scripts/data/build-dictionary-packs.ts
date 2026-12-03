/**
 * Build-time pipeline for the downloadable dictionary packs (ENGC-215, ENGC-216):
 * Wiktionary extracts (kaikki.org), CFDICT and HanDeDict -> one dictionary file per language pair,
 * plus `packs.manifest.json` with every source's version and checksum, and a report.
 *
 *   bun scripts/data/build-dictionary-packs.ts [--learning en|zh] [--only vi,fr] [--refresh]
 *                                              [--cache <dir>] [--version <v>]
 *
 * Dumps are cached outside the repository (default `../engclaw-data-cache`, or
 * ENGCLAW_DATA_CACHE). A cached file is reused as it is: the same cache gives the same packs.
 * Packs go to `<cache>/packs`. Nothing built here is committed or uploaded.
 */
import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream, existsSync, readFileSync } from 'node:fs'
import { mkdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { createGunzip, gunzipSync } from 'node:zlib'
// @ts-expect-error The script runs under Bun, whose SQLite needs no native module.
import { Database } from 'bun:sqlite'
import {
  SOURCE_FILE_SUFFIX,
  createSourceWriter,
  lookupSource,
  type PackSense,
  type SourceLanguage,
  type SourceMeta,
} from '../../packages/dictionary/src'
import {
  EDITIONS,
  ENGLISH_TARGETS,
  MandarinSpellings,
  PackBuilder,
  commonWords,
  definitions,
  inflections,
  parseCedictLine,
  passes,
  translations,
  type KaikkiEntry,
} from './dictionary-packs'

const USER_AGENT =
  'engclaw-data-pipeline/0.1 (+https://github.com/pikann/engclaw; open-source build-time script)'
const ROOT = resolve(import.meta.dirname, '../..')
const DATA = join(ROOT, 'apps/desktop/resources/data')

const args = process.argv.slice(2)
const option = (name: string): string | undefined =>
  args.includes(name) ? args[args.indexOf(name) + 1] : undefined
const CACHE = resolve(
  option('--cache') ?? process.env['ENGCLAW_DATA_CACHE'] ?? join(ROOT, '../engclaw-data-cache'),
)
const OUT = join(CACHE, 'packs')
const VERSION = option('--version') ?? new Date().toISOString().slice(0, 10)
const only = option('--only')?.split(',')
const learning = option('--learning') as SourceLanguage | undefined
const refresh = args.includes('--refresh')

interface SourceFile {
  name: string
  url: string
  file: string
}
interface SourceRecord extends SourceFile {
  bytes: number
  sha256: string
  /** The server's date for the file when it was fetched. */
  modified: string
}

const kaikkiEdition = (edition: string): SourceFile => ({
  name: `${edition}.wiktionary`,
  url: `https://kaikki.org/dictionary/downloads/${edition}/${edition}-extract.jsonl.gz`,
  file: `${edition}-extract.jsonl.gz`,
})
const ENGLISH_WIKTIONARY: SourceFile = {
  name: 'en.wiktionary',
  url: 'https://kaikki.org/dictionary/English/kaikki.org-dictionary-English.jsonl',
  file: 'kaikki.org-dictionary-English.jsonl',
}
const FREQUENCY = (language: 'en' | 'zh_cn'): SourceFile => ({
  name: `FrequencyWords ${language}`,
  url: `https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/${language}/${language}_50k.txt`,
  file: `${language}_50k.txt`,
})
const CFDICT: SourceFile = {
  name: 'CFDICT',
  url: 'https://chine.in/assets/cfdict/cfdict.u8',
  file: 'cfdict.u8',
}
const HANDEDICT: SourceFile = {
  name: 'HanDeDict',
  url: 'https://raw.githubusercontent.com/gugray/HanDeDict/master/handedict.u8',
  file: 'handedict.u8',
}

const used = new Map<string, SourceRecord>()

async function checksum(path: string): Promise<string> {
  const hash = createHash('sha256')
  await pipeline(createReadStream(path), hash)
  return hash.digest('hex')
}

/** The cached copy of a source, fetched once; records what was used. */
async function source(from: SourceFile): Promise<string> {
  const path = join(CACHE, from.file)
  const note = `${path}.json`
  if (refresh || !existsSync(path)) {
    await new Promise((r) => setTimeout(r, 1100))
    console.log(`fetching ${from.url}`)
    const response = await fetch(from.url, { headers: { 'user-agent': USER_AGENT } })
    if (!response.ok || !response.body) throw new Error(`${from.url}: HTTP ${response.status}`)
    await pipeline(Readable.fromWeb(response.body as never), createWriteStream(`${path}.part`))
    await rename(`${path}.part`, path)
    await writeFile(note, JSON.stringify({ modified: response.headers.get('last-modified') ?? '' }))
  }
  if (!used.has(from.file)) {
    const modified = existsSync(note)
      ? (JSON.parse(readFileSync(note, 'utf8')) as { modified: string }).modified
      : (await stat(path)).mtime.toUTCString()
    used.set(from.file, {
      ...from,
      bytes: (await stat(path)).size,
      sha256: await checksum(path),
      modified,
    })
  }
  return path
}

async function* lines(path: string): AsyncGenerator<string> {
  const file = createReadStream(path)
  const input = path.endsWith('.gz') ? file.pipe(createGunzip()) : file
  yield* createInterface({ input, crlfDelay: Infinity })
}

/** Entries of a Wiktionary extract in one language, reading only the lines that can be. */
async function* entries(path: string, marker: RegExp): AsyncGenerator<KaikkiEntry> {
  for await (const line of lines(path)) if (marker.test(line)) yield JSON.parse(line) as KaikkiEntry
}

interface Report {
  id: string
  language: string
  entries: number
  coverage: number
  built: boolean
  bytes?: number
  sha256?: string
  file?: string
  sources: string[]
  samples?: Record<string, string>
}

const SAMPLES: Record<SourceLanguage, string[]> = {
  en: ['water', 'run', 'books', 'beautiful', 'government', 'went'],
  zh: ['水', '学习', '學習', 'xue2 xi2', '朋友', '中国'],
}

async function write(
  learningLanguage: SourceLanguage,
  language: string,
  pack: PackBuilder,
  common: string[],
  sources: SourceFile[],
  license: string,
  attribution: string,
): Promise<Report> {
  const id = `pack-${learningLanguage}-${language}`
  const coverage = pack.coverage(common)
  const report: Report = {
    id,
    language,
    entries: pack.size,
    coverage: Math.round(coverage * 1000) / 1000,
    built: passes(learningLanguage, coverage),
    sources: sources.map((s) => s.name),
  }
  const file = `${id}${SOURCE_FILE_SUFFIX}`
  const path = join(OUT, file)
  await rm(path, { force: true })
  if (!report.built) return report
  const names = new Intl.DisplayNames(['en'], { type: 'language' })
  const meta: SourceMeta = {
    name: `${names.of(learningLanguage)} – ${names.of(language)} (${
      sources[0]!.name.includes('wiktionary') ? 'Wiktionary' : sources[0]!.name
    })`,
    origin: 'pack',
    learningLanguage,
    targetLanguage: language,
    source: sources.map((s) => s.name).join(', '),
    license,
    attribution,
    url: 'https://kaikki.org/dictionary/rawdata.html',
    version: VERSION,
    contentFormat: 'senses',
  }
  const db = new Database(path)
  db.exec('PRAGMA journal_mode = OFF')
  const writer = createSourceWriter(db, meta)
  for (const entry of pack.entries()) writer.add(entry)
  report.entries = writer.finish()
  db.exec('VACUUM')
  report.samples = Object.fromEntries(
    SAMPLES[learningLanguage].map((word) => {
      const hit = lookupSource(db, learningLanguage, word)[0]
      const first = hit ? (JSON.parse(hit.content) as PackSense[])[0]!.definition : '(none)'
      return [word, first.slice(0, 80)]
    }),
  )
  db.close()
  report.file = file
  report.bytes = (await stat(path)).size
  report.sha256 = await checksum(path)
  console.log(
    `${id}: ${report.entries} entries, ${(coverage * 100).toFixed(1)}%, ${report.bytes} bytes`,
  )
  return report
}

const wiktionaryCredit = (languages: string[]) =>
  `Wiktionary contributors (${languages.map((l) => `https://${l}.wiktionary.org`).join(', ')}), ` +
  'extracted with Wiktextract by kaikki.org. Licensed CC BY-SA 4.0 ' +
  '(https://creativecommons.org/licenses/by-sa/4.0/). Entries were filtered and merged.'

async function englishPacks(): Promise<Report[]> {
  const targets = ENGLISH_TARGETS.filter((t) => !only || only.includes(t.language))
  const builtIn = new Database(join(DATA, 'dictionary.sqlite'), { readonly: true })
  const norms = new Set(
    (builtIn.prepare('SELECT norm FROM entries').all() as { norm: string }[]).map((r) => r.norm),
  )
  builtIn.close()
  const common = commonWords(readFileSync(await source(FREQUENCY('en')), 'utf8'), (w) =>
    norms.has(w),
  )

  // The big English extract is read once; what each language needs from it is set aside on disk.
  const work = join(CACHE, 'work')
  await rm(work, { recursive: true, force: true })
  await mkdir(work, { recursive: true })
  const part = (name: string) => createWriteStream(join(work, `${name}.jsonl`))
  const outputs = new Map(targets.map((t) => [t.language, part(`tr-${t.language}`)]))
  const forms = new Map<string, string[]>()
  console.log('reading the English Wiktionary extract')
  for await (const entry of entries(await source(ENGLISH_WIKTIONARY), /"(translations|forms)"/)) {
    const word = entry.word
    if (!word || (entry.lang_code && entry.lang_code !== 'en')) continue
    const inflected = inflections(entry)
    if (inflected.length) forms.set(word, [...(forms.get(word) ?? []), ...inflected])
    for (const [language, senses] of translations(entry, targets)) {
      const out = outputs.get(language)!
      if (!out.write(`${JSON.stringify([word, senses])}\n`))
        await new Promise((r) => out.once('drain', r))
    }
  }
  await Promise.all([...outputs.values()].map((out) => new Promise((r) => out.end(r))))

  const reports: Report[] = []
  for (const { language } of targets) {
    const pack = new PackBuilder()
    const sources: SourceFile[] = []
    // Definitions written in the language come first, then the translation tables.
    if ((EDITIONS as readonly string[]).includes(language)) {
      const edition = kaikkiEdition(language)
      sources.push(edition)
      for await (const entry of entries(await source(edition), /"lang_code": ?"en"/)) {
        if (entry.lang_code !== 'en' || !entry.word) continue
        pack.add(entry.word, definitions(entry), forms.get(entry.word))
      }
    }
    sources.push(ENGLISH_WIKTIONARY)
    for await (const line of lines(join(work, `tr-${language}.jsonl`))) {
      const [word, senses] = JSON.parse(line) as [string, PackSense[]]
      pack.add(word, senses, forms.get(word))
    }
    reports.push(
      await write(
        'en',
        language,
        pack,
        common,
        sources,
        'CC BY-SA 4.0',
        wiktionaryCredit([...new Set(sources.map((s) => s.name.split('.')[0]!))]),
      ),
    )
  }
  await rm(work, { recursive: true, force: true })
  return reports
}

async function mandarinPacks(): Promise<Report[]> {
  const spellings = new MandarinSpellings()
  const cedict = gunzipSync(readFileSync(join(DATA, 'cedict.txt.gz'))).toString('utf8')
  for (const line of cedict.split(/\r?\n/)) {
    const parsed = parseCedictLine(line)
    if (parsed) spellings.add(parsed)
  }
  const common = commonWords(
    readFileSync(await source(FREQUENCY('zh_cn')), 'utf8'),
    (w) => /\p{Script=Han}/u.test(w) && spellings.has(w),
  )
  const reports: Report[] = []
  const wanted = (language: string) => !only || only.includes(language)

  const cedictLike = [
    {
      language: 'fr',
      from: CFDICT,
      license: 'CC BY-SA 3.0',
      credit:
        'CFDICT, Chine Informations (https://chine.in/mandarin/dictionnaire/CFDICT/), ' +
        'CC BY-SA 3.0 (https://creativecommons.org/licenses/by-sa/3.0/).',
    },
    {
      language: 'de',
      from: HANDEDICT,
      license: 'CC BY-SA 3.0',
      credit:
        'HanDeDict contributors (https://handedict.zydeo.net/), published by Gábor L Ugray, ' +
        'CC BY-SA 3.0 (https://creativecommons.org/licenses/by-sa/3.0/).',
    },
  ]
  for (const { language, from, license, credit } of cedictLike) {
    if (!wanted(language)) continue
    const pack = new PackBuilder()
    for await (const line of lines(await source(from))) {
      const parsed = parseCedictLine(line)
      if (!parsed) continue
      pack.add(
        parsed.simplified,
        parsed.definitions.map((definition) => ({ pos: '', definition })),
        parsed.traditional === parsed.simplified ? [] : [parsed.traditional],
        parsed.pinyin ? [parsed.pinyin] : [],
      )
    }
    reports.push(await write('zh', language, pack, common, [from], license, credit))
  }

  // Every other edition is measured; the ones that pass the bar are built.
  for (const language of EDITIONS.filter((l) => wanted(l) && l !== 'fr' && l !== 'de')) {
    const edition = kaikkiEdition(language)
    const pack = new PackBuilder()
    for await (const entry of entries(await source(edition), /"lang_code": ?"(zh|cmn)"/)) {
      if (!entry.word || (entry.lang_code !== 'zh' && entry.lang_code !== 'cmn')) continue
      const word = spellings.headword(entry.word)
      const { forms, readings } = spellings.spelling(word)
      pack.add(
        word,
        definitions(entry),
        entry.word === word ? forms : [...forms, entry.word],
        readings,
      )
    }
    reports.push(
      await write(
        'zh',
        language,
        pack,
        common,
        [edition],
        'CC BY-SA 4.0',
        wiktionaryCredit([language]),
      ),
    )
  }
  return reports
}

await mkdir(OUT, { recursive: true })
const reports: [SourceLanguage, Report[]][] = []
if (learning !== 'zh') reports.push(['en', await englishPacks()])
if (learning !== 'en') reports.push(['zh', await mandarinPacks()])

for (const [language, list] of reports) {
  const built = list.filter((r) => r.built)
  const manifest = {
    version: VERSION,
    learningLanguage: language,
    packs: built,
    /** Measured, but below the quality bar: these languages use dictionary import. */
    belowBar: list
      .filter((r) => !r.built)
      .map(({ language, coverage }) => ({ language, coverage })),
    sources: [...used.values()].sort((a, b) => a.file.localeCompare(b.file)),
  }
  await writeFile(
    join(OUT, `packs-${language}.manifest.json`),
    `${JSON.stringify(manifest, null, 2)}\n`,
  )
  console.log(
    `${language}: ${built.length} packs built; below the bar: ${manifest.belowBar
      .map((r) => `${r.language} ${(r.coverage * 100).toFixed(1)}%`)
      .join(', ')}`,
  )
}
