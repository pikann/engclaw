/**
 * Turns built packs into what is published and what the app ships (ENGC-217):
 * a staging folder for the Hugging Face dataset (packs, manifests and a licence card) and, once the
 * dataset revision is known, `apps/desktop/resources/dictionaries.json`, which pins every pack.
 *
 *   bun scripts/data/write-pack-catalog.ts [--cache <dir>] --repo <owner/name> [--revision <sha>]
 *
 * Without --revision only the staging folder is written. Nothing is uploaded by this script.
 */
import { createHash } from 'node:crypto'
import { copyFileSync, linkSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
// @ts-expect-error The script runs under Bun, whose SQLite needs no native module.
import { Database } from 'bun:sqlite'
import { readSourceMeta } from '../../packages/dictionary/src'
import { Catalog } from '../../packages/models/src/catalog'

const ROOT = resolve(import.meta.dirname, '../..')
const args = process.argv.slice(2)
const option = (name: string): string | undefined =>
  args.includes(name) ? args[args.indexOf(name) + 1] : undefined
const CACHE = resolve(
  option('--cache') ?? process.env['ENGCLAW_DATA_CACHE'] ?? join(ROOT, '../engclaw-data-cache'),
)
const repo = option('--repo')
const revision = option('--revision')
if (!repo) throw new Error('--repo <owner/name> is required')
if (revision && !/^[0-9a-f]{40}$/.test(revision))
  throw new Error('--revision must be a full commit sha')

const PACKS = join(CACHE, 'packs')
const STAGE = join(CACHE, 'publish')
rmSync(STAGE, { recursive: true, force: true })
mkdirSync(join(STAGE, 'packs'), { recursive: true })

interface Manifest {
  packs: { id: string; file: string; bytes: number; sha256: string; coverage: number }[]
}

const rows: string[] = []
const credits = new Set<string>()
const models = (['en', 'zh'] as const).flatMap((learning) => {
  const name = `packs-${learning}.manifest.json`
  copyFileSync(join(PACKS, name), join(STAGE, name))
  const manifest = JSON.parse(readFileSync(join(PACKS, name), 'utf8')) as Manifest
  return manifest.packs.map((pack) => {
    const path = join(PACKS, pack.file)
    const data = readFileSync(path)
    const sha256 = createHash('sha256').update(data).digest('hex')
    if (sha256 !== pack.sha256) throw new Error(`${pack.file} changed since it was built`)
    const db = new Database(path, { readonly: true })
    const meta = readSourceMeta(db)!
    db.close()
    linkSync(path, join(STAGE, 'packs', pack.file))
    credits.add(meta.attribution)
    rows.push(
      `| \`${pack.file}\` | ${meta.name} | ${meta.entries.toLocaleString('en')} | ` +
        `${(pack.coverage * 100).toFixed(1)}% | ${(pack.bytes / 1e6).toFixed(1)} MB | ` +
        `${meta.license} | ${meta.source} |`,
    )
    return {
      id: pack.id,
      name: meta.name,
      license: meta.license,
      repo,
      type: 'dataset' as const,
      revision: revision ?? '0'.repeat(40),
      dictionary: {
        learningLanguage: meta.learningLanguage,
        targetLanguage: meta.targetLanguage,
        version: meta.version,
        entries: meta.entries,
      },
      files: [{ path: `packs/${pack.file}`, size: data.length, sha256 }],
    }
  })
})

writeFileSync(
  join(STAGE, 'README.md'),
  `---
license: other
license_name: per-file-cc-by-sa
pretty_name: Engclaw dictionary packs
---

# Engclaw dictionary packs

Offline dictionaries for [Engclaw](https://github.com/pikann/engclaw), built by
\`scripts/data/build-dictionary-packs.ts\` from openly licensed data. Each file is a SQLite database
under **its own licence**, listed below and stored inside the file. They are separate works from the
application, which is GPL-3.0-or-later. Redistributing or adapting a pack means keeping its licence
and attribution.

"Common words" is the share of the 5,000 most frequent words of the language being learned that the
pack has an entry for. Entry quality has not been reviewed.

| File | Dictionary | Entries | Common words | Size | Licence | Sources |
|---|---|---|---|---|---|---|
${rows.join('\n')}

## Attribution

${[...credits].map((c) => `- ${c}`).join('\n')}

## Takedown

To report content that should not be here, open an issue at
<https://github.com/pikann/engclaw/issues>. It will be removed promptly.
`,
)

console.log(`staged ${models.length} packs in ${STAGE}`)
if (revision) {
  const catalog = Catalog.parse({ models })
  const out = join(ROOT, 'apps/desktop/resources/dictionaries.json')
  writeFileSync(out, `${JSON.stringify(catalog, null, 2)}\n`)
  console.log(`wrote ${out}`)
}
