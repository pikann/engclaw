/**
 * From picked files to a finished dictionary file: stage them, recognise the format, then write
 * the common format. Runs in a worker thread; nothing here touches the network.
 */
import { createHash } from 'node:crypto'
import { mkdirSync, readdirSync, rmSync, statSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { createSourceWriter, normalizeKey, type SqlWriteDb } from '@engclaw/dictionary'
import type { DictionaryImportPreview, LearningLanguage } from '@engclaw/ipc-contract'
import { ARCHIVE_PATTERN, extractArchive } from './archive'
import {
  ImportError,
  LIMITS,
  suggestLanguages,
  type ImportSource,
  type Limits,
  type Progress,
  type StagedFile,
} from './common'
import { openMdict } from './mdict'
import { openMobi } from './mobi'
import { openStarDict } from './stardict'

export type WriteDb = SqlWriteDb & { close(): void }
export type OpenDb = (path: string) => WriteDb

/** What may sit beside a picked file, by format: the other parts of the same dictionary. */
const FAMILIES: [picked: RegExp, parts: RegExp][] = [
  [/\.(ifo|idx|idx\.gz|dict|dict\.dz|syn)$/i, /^(ifo|idx|idx\.gz|dict|dict\.dz|syn)$/i],
  [/\.(mdx|mdd)$/i, /^(mdx|mdd|\d+\.mdd|css)$/i],
]

/** Files that belong to a picked file: same folder, same name, and StarDict's `res` folder. */
function companions(path: string): StagedFile[] {
  const directory = dirname(path)
  const name = basename(path)
  const family = FAMILIES.find(([picked]) => picked.test(name))
  if (!family) return [{ name, path }]
  const stem = name.replace(/(\.\d+\.mdd|\.idx\.gz|\.dict\.dz|\.[a-z]+)$/i, '')
  const related = (other: string) =>
    other.startsWith(`${stem}.`) && family[1].test(other.slice(stem.length + 1))
  const files: StagedFile[] = readdirSync(directory, { withFileTypes: true })
    .filter((e) => e.isFile() && (e.name === name || related(e.name)))
    .map((e) => ({ name: e.name, path: join(directory, e.name) }))
  if (family === FAMILIES[0]) {
    try {
      for (const e of readdirSync(join(directory, 'res'), { withFileTypes: true }))
        if (e.isFile()) files.push({ name: `res/${e.name}`, path: join(directory, 'res', e.name) })
    } catch {
      // most dictionaries have no pictures
    }
  }
  return files
}

export async function stageFiles(
  paths: string[],
  workDirectory: string,
  limits: Limits = LIMITS,
  progress: Progress = () => {},
): Promise<StagedFile[]> {
  mkdirSync(workDirectory, { recursive: true })
  const staged = new Map<string, StagedFile>()
  for (const path of paths) {
    if (!statSync(path).isFile()) throw new ImportError('unsupported', 'choose files, not folders')
    const found = ARCHIVE_PATTERN.test(path)
      ? await extractArchive(path, workDirectory, limits, progress)
      : companions(path)
    for (const file of found) staged.set(file.name, file)
  }
  return [...staged.values()]
}

/** Opens the one dictionary among the staged files. */
export async function openImport(
  files: StagedFile[],
  workDirectory: string,
  limits: Limits = LIMITS,
): Promise<ImportSource> {
  const of = (pattern: RegExp) => files.filter((f) => pattern.test(f.name))
  const found = [...of(/\.ifo$/i), ...of(/\.mdx$/i), ...of(/\.(mobi|prc|azw)$/i)]
  if (!found.length)
    throw new ImportError('unsupported', 'no StarDict, MDict or Kindle dictionary was found')
  if (found.length > 1)
    throw new ImportError('unsupported', 'there is more than one dictionary; import one at a time')
  const main = found[0]!
  if (/\.ifo$/i.test(main.name)) return openStarDict(main, files, workDirectory, limits)
  if (/\.mdx$/i.test(main.name)) return openMdict(main, files, limits)
  return openMobi(main, limits)
}

export async function inspectImport(
  files: StagedFile[],
  workDirectory: string,
  limits: Limits = LIMITS,
): Promise<DictionaryImportPreview> {
  const source = await openImport(files, workDirectory, limits)
  try {
    if (!source.entries) throw new ImportError('not-dictionary', 'the dictionary has no entries')
    const { words, text } = source.sample()
    return {
      format: source.format,
      name: source.name.slice(0, 120),
      entries: source.entries,
      ...suggestLanguages(source.languages, words, text),
      samples: words.slice(0, 5),
    }
  } finally {
    source.close()
  }
}

export interface ImportChoice {
  name: string
  learningLanguage: LearningLanguage
  targetLanguage: string
}

/** The same name and language pair is the same dictionary: importing it again replaces it. */
export const importedId = ({ name, learningLanguage, targetLanguage }: ImportChoice): string =>
  `imp-${createHash('sha256')
    .update(`${normalizeKey(name)}\0${learningLanguage}\0${targetLanguage.toLowerCase()}`)
    .digest('hex')
    .slice(0, 16)}`

/** Writes the dictionary file at `output`; on any failure the file is removed. */
export async function writeImport(
  files: StagedFile[],
  workDirectory: string,
  output: string,
  choice: ImportChoice,
  openDb: OpenDb,
  progress: Progress = () => {},
  limits: Limits = LIMITS,
): Promise<number> {
  const source = await openImport(files, workDirectory, limits)
  let db: WriteDb | undefined
  try {
    db = openDb(output)
    db.exec('PRAGMA journal_mode = OFF')
    db.exec('PRAGMA synchronous = OFF')
    const writer = createSourceWriter(db, {
      name: choice.name,
      origin: 'imported',
      learningLanguage: choice.learningLanguage,
      targetLanguage: choice.targetLanguage,
      source: source.url || source.name,
      license: '',
      attribution: source.description.slice(0, 2000),
      url: /^https?:\/\//i.test(source.url) ? source.url : '',
      version: source.version,
      contentFormat: source.contentFormat,
    })
    source.write(writer, choice.learningLanguage, progress)
    const count = writer.finish()
    if (!count) throw new ImportError('not-dictionary', 'no entry could be read')
    db.close()
    return count
  } catch (error) {
    db?.close()
    rmSync(output, { force: true })
    throw error
  } finally {
    source.close()
  }
}
