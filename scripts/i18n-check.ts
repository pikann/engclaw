// Keeps every locale in step with English in structure and format. Run: bun scripts/i18n-check.ts
// Exits 1 on any problem. Translation content (placeholders, plural forms, completeness) is
// checked by tests/i18n-parity.test.ts and scripts/i18n-report.ts; this checks the files themselves:
//   - each locale folder has exactly the namespace files English has, and an entry in meta.json
//   - every file is valid JSON in one canonical layout (2 spaces, UTF-8 characters, final newline)
//   - keys appear in the same order as in English, so a diff of two locales lines up
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

type Json = { [key: string]: unknown }

const root = join(import.meta.dirname, '../packages/i18n/locales')
const SOURCE = 'en'
const problems: string[] = []

const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v)

/** `a.b.c` paths of every key, parents before children, in file order. */
function paths(o: Json, prefix = ''): string[] {
  return Object.entries(o).flatMap(([k, v]) => [
    `${prefix}${k}`,
    ...(isObject(v) ? paths(v, `${prefix}${k}.`) : []),
  ])
}

function load(tag: string, file: string): Json | null {
  const path = join(root, tag, file)
  const raw = readFileSync(path, 'utf8')
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch (e) {
    problems.push(`${tag}/${file}: not valid JSON (${(e as Error).message})`)
    return null
  }
  if (!isObject(parsed)) {
    problems.push(`${tag}/${file}: must be a JSON object`)
    return null
  }
  if (raw !== `${JSON.stringify(parsed, null, 2)}\n`)
    problems.push(`${tag}/${file}: not in the canonical layout (2 spaces, final newline)`)
  return parsed
}

const folders = (dir: string) =>
  readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort()
const jsonFiles = (dir: string) =>
  readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()

const tags = folders(root)
if (!tags.includes(SOURCE)) throw new Error(`No ${SOURCE} locale in ${root}`)
const files = jsonFiles(join(root, SOURCE))
const meta = JSON.parse(readFileSync(join(root, 'meta.json'), 'utf8')) as Record<string, unknown>
const source = new Map(files.map((f) => [f, load(SOURCE, f)]))

for (const tag of tags) {
  const entry = meta[tag]
  if (
    !isObject(entry) ||
    typeof entry['name'] !== 'string' ||
    !['ltr', 'rtl'].includes(String(entry['dir']))
  )
    problems.push(`${tag}: needs a meta.json entry with a name and a dir of ltr or rtl`)
  if (tag === SOURCE) continue
  const present = jsonFiles(join(root, tag))
  for (const f of files) if (!present.includes(f)) problems.push(`${tag}/${f}: missing`)
  for (const f of present)
    if (!files.includes(f)) problems.push(`${tag}/${f}: not a ${SOURCE} file`)
  for (const f of files) {
    if (!present.includes(f)) continue
    const locale = load(tag, f)
    const en = source.get(f)
    if (!locale || !en) continue
    // Only keys both files have are compared, so a missing translation is not an ordering error.
    const enPaths = paths(en)
    const localePaths = paths(locale)
    const inBoth = new Set(enPaths.filter((p) => localePaths.includes(p)))
    const want = enPaths.filter((p) => inBoth.has(p))
    const have = localePaths.filter((p) => inBoth.has(p))
    const at = want.findIndex((p, i) => p !== have[i])
    if (at >= 0) problems.push(`${tag}/${f}: key order differs from ${SOURCE} at "${want[at]}"`)
  }
}
for (const tag of Object.keys(meta))
  if (!existsSync(join(root, tag))) problems.push(`${tag}: in meta.json but has no locale folder`)

for (const p of problems) console.error(p)
console.log(
  problems.length === 0
    ? `i18n: ${tags.length} locales in step with ${SOURCE}`
    : `i18n: ${problems.length} problem(s)`,
)
process.exit(problems.length > 0 ? 1 : 0)
