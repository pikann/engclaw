// Per-locale translation completeness and problems. Run: bun scripts/i18n-report.ts
// Exits 1 on any problem; with --min <percent> also on a locale below that bar (release uses 90).
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { checkLocale, type Bundle } from '../packages/i18n/src/check'

const root = join(import.meta.dirname, '../packages/i18n/locales')
const NAMESPACES = ['common', 'guide', 'main']
const read = (tag: string, ns: string): Bundle =>
  JSON.parse(readFileSync(join(root, tag, `${ns}.json`), 'utf8')) as Bundle
const minArg = process.argv.indexOf('--min')
const min = minArg > 0 ? Number(process.argv[minArg + 1]) : 0

let failed = false
const tags = readdirSync(root, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
for (const tag of tags.filter((t) => t !== 'en').sort()) {
  const reports = NAMESPACES.map((ns) => checkLocale(tag, read('en', ns), read(tag, ns)))
  const done = reports.reduce((n, r) => n + r.translated, 0)
  const all = reports.reduce((n, r) => n + r.total, 0)
  const pct = Math.round((1000 * done) / all) / 10
  const problems = reports.flatMap((r, i) => r.problems.map((p) => `${NAMESPACES[i]}: ${p}`))
  console.log(`${tag.padEnd(10)} ${String(pct).padStart(5)}%  ${problems.length} problems`)
  for (const p of problems) console.log(`    ${p}`)
  if (problems.length > 0 || pct < min) failed = true
}
process.exit(failed ? 1 : 0)
