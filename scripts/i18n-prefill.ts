// Fills the strings a locale is missing with machine translations, for a person to review.
//
//   bun scripts/i18n-prefill.ts <tag>                 dry run: what would be sent, with a size and cost estimate
//   bun scripts/i18n-prefill.ts <tag> --apply         translate and write (needs the service settings below)
//   bun scripts/i18n-prefill.ts <tag> --export <file>   write the strings still to translate (id -> English, forms needed)
//   bun scripts/i18n-prefill.ts <tag> --from <file>     write translations from an answers file (no service, no network)
//   options: --ns common,guide,main   --limit <n items per namespace>
//
// The translation service and its cost must be agreed with the project owner before the first --apply.
// Any OpenAI-compatible chat-completions endpoint works. Settings come from the environment only and
// are never written to a file or printed:
//   I18N_API_URL    e.g. https://api.example.com/v1
//   I18N_API_KEY    the key
//   I18N_MODEL      the model name
//   I18N_PRICE_IN_PER_MTOK / I18N_PRICE_OUT_PER_MTOK   (optional) USD per million tokens, for the estimate
//
// Only missing or empty strings are filled; human translations are never overwritten. Mouth and tongue
// instructions stay English. Answers that lose a {{placeholder}} or a plural form are rejected. The result
// must pass the locale checks or nothing is written. Filled keys are listed in
// packages/i18n/review/<tag>.json (import into Weblate as "needs editing") and the locale is marked
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { checkLocale, type Bundle } from '../packages/i18n/src/check'
import {
  buildPrompt,
  parseGlossary,
  prefill,
  planPrefill,
  unflatten,
  type PrefillRequest,
  type Translator,
} from '../packages/i18n/src/prefill'

const pkg = join(import.meta.dirname, '../packages/i18n')
const read = (path: string): Bundle =>
  existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as Bundle) : {}

function parseArgs(argv: string[]) {
  const tag = argv.find(
    (a) =>
      !a.startsWith('--') &&
      argv[argv.indexOf(a) - 1] !== '--ns' &&
      argv[argv.indexOf(a) - 1] !== '--limit',
  )
  const value = (flag: string) => argv[argv.indexOf(flag) + 1]
  return {
    tag,
    apply: argv.includes('--apply') || argv.includes('--from'),
    exportFile: argv.includes('--export') ? value('--export') : undefined,
    fromFile: argv.includes('--from') ? value('--from') : undefined,
    namespaces: (argv.includes('--ns') ? value('--ns')! : 'common,guide,main').split(','),
    limit: argv.includes('--limit') ? Number(value('--limit')) : undefined,
  }
}

/** Answers from a file: `{ ns: { id: "text" | { form: "text" } } }`. A plain string answers a plain item. */
function fileTranslator(all: Record<string, Record<string, unknown>>, ns?: string): Translator {
  return async (req: PrefillRequest) => {
    const answers = ns ? (all[ns] ?? {}) : {}
    const out: Record<string, Record<string, string>> = {}
    for (const item of req.items) {
      const a = answers[item.id]
      if (typeof a === 'string') out[item.id] = { plain: a }
      else if (a && typeof a === 'object') out[item.id] = a as Record<string, string>
    }
    return out
  }
}

function openAiTranslator(languageName: string): Translator {
  const url = process.env['I18N_API_URL']
  const key = process.env['I18N_API_KEY']
  const model = process.env['I18N_MODEL']
  if (!url || !key || !model) {
    console.error(
      'Set I18N_API_URL, I18N_API_KEY and I18N_MODEL in the environment (see the top of this file).',
    )
    process.exit(2)
  }
  return async (req: PrefillRequest) => {
    const { system, user } = buildPrompt(req, languageName)
    const res = await fetch(`${url.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model,
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
      }),
    })
    if (!res.ok) throw new Error(`translation service answered ${res.status}`)
    const body = (await res.json()) as { choices?: { message?: { content?: string } }[] }
    const text = body.choices?.[0]?.message?.content ?? '{}'
    return JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, '')) as Record<
      string,
      Record<string, string>
    >
  }
}

async function main(): Promise<void> {
  const { tag, apply, namespaces, limit, exportFile, fromFile } = parseArgs(process.argv.slice(2))
  if (!tag || tag === 'en') {
    console.error(
      'usage: bun scripts/i18n-prefill.ts <tag> [--apply] [--ns common,guide,main] [--limit n]',
    )
    process.exit(2)
  }
  const metaPath = join(pkg, 'locales/meta.json')
  const meta = JSON.parse(readFileSync(metaPath, 'utf8')) as Record<
    string,
    { name: string; dir: string }
  >
  if (!meta[tag]) {
    console.error(`Add "${tag}" to packages/i18n/locales/meta.json first (name and direction).`)
    process.exit(2)
  }
  const languageName = new Intl.DisplayNames(['en'], { type: 'language' }).of(tag) ?? tag
  const glossary = parseGlossary(readFileSync(join(pkg, 'glossary.csv'), 'utf8'))

  if (exportFile) {
    // Compact work list: plain strings as text, plural groups as { form: English } plus the forms needed.
    const work: Record<string, Record<string, unknown>> = {}
    for (const ns of namespaces) {
      const plan = planPrefill(
        tag,
        read(join(pkg, `locales/en/${ns}.json`)),
        read(join(pkg, `locales/${tag}/${ns}.json`)),
      )
      work[ns] = Object.fromEntries(
        plan.items.map((i) => [
          i.id,
          i.plural ? { need: i.need, en: i.source } : i.source['plain'],
        ]),
      )
    }
    mkdirSync(dirname(exportFile), { recursive: true })
    writeFileSync(
      exportFile,
      JSON.stringify(work, null, 0)
        .replace(/\],"/g, '],\n"')
        .replace(/",("[^"]+":)/g, '",\n$1'),
    )
    console.log(`Wrote ${exportFile}`)
    return
  }

  // Dry run: size and cost, no network.
  let chars = 0
  let count = 0
  for (const ns of namespaces) {
    const plan = planPrefill(
      tag,
      read(join(pkg, `locales/en/${ns}.json`)),
      read(join(pkg, `locales/${tag}/${ns}.json`)),
    )
    const items = limit ? plan.items.slice(0, limit) : plan.items
    count += items.length
    chars += items.reduce((n, i) => n + Object.values(i.source).join('').length, 0)
    console.log(`${ns}: ${items.length} to translate, ${plan.skipped.length} left alone`)
    for (const s of plan.skipped.filter((x) => x.reason.startsWith('mouth')).slice(0, 3))
      console.log(`  stays English: ${s.id}`)
  }
  const tokensIn = Math.round(chars / 3.5) + Math.ceil(count / 40) * (400 + glossary.length * 30)
  const tokensOut = Math.round(chars / 3)
  const pIn = Number(process.env['I18N_PRICE_IN_PER_MTOK'])
  const pOut = Number(process.env['I18N_PRICE_OUT_PER_MTOK'])
  console.log(
    `Estimate: about ${tokensIn} tokens in, ${tokensOut} out` +
      (pIn > 0 && pOut > 0
        ? `, about $${((tokensIn * pIn + tokensOut * pOut) / 1e6).toFixed(2)}`
        : ' (set I18N_PRICE_IN_PER_MTOK and I18N_PRICE_OUT_PER_MTOK for a cost)'),
  )
  if (!apply) {
    console.log(
      'Dry run only. Nothing was sent. Re-run with --apply once the service and cost are agreed.',
    )
    return
  }

  const answersByNs = fromFile
    ? (JSON.parse(readFileSync(fromFile, 'utf8')) as Record<string, Record<string, unknown>>)
    : null
  const translator: Translator = answersByNs
    ? fileTranslator(answersByNs)
    : openAiTranslator(languageName)
  const writes: Record<string, Bundle> = {}
  const review: Record<string, string[]> = {}
  for (const ns of namespaces) {
    const source = read(join(pkg, `locales/en/${ns}.json`))
    const locale = read(join(pkg, `locales/${tag}/${ns}.json`))
    const result = await prefill({
      tag,
      source,
      locale,
      translator: answersByNs ? fileTranslator(answersByNs, ns) : translator,
      glossary,
      limit,
    })
    const merged = unflatten(result.flat)
    const problems = checkLocale(tag, source, merged).problems
    for (const r of result.rejected) console.log(`${ns}: rejected ${r.id}: ${r.reason}`)
    if (problems.length > 0) {
      console.error(
        `${ns}: the result fails the locale checks, nothing written:\n  ${problems.join('\n  ')}`,
      )
      process.exit(1)
    }
    writes[ns] = merged
    review[ns] = result.filled
    console.log(`${ns}: filled ${result.filled.length} strings`)
  }
  mkdirSync(join(pkg, `locales/${tag}`), { recursive: true })
  for (const [ns, bundle] of Object.entries(writes))
    writeFileSync(join(pkg, `locales/${tag}/${ns}.json`), JSON.stringify(bundle, null, 2) + '\n')
  const reviewPath = join(pkg, `review/${tag}.json`)
  mkdirSync(join(pkg, 'review'), { recursive: true })
  const before = existsSync(reviewPath)
    ? (JSON.parse(readFileSync(reviewPath, 'utf8')) as Record<string, string[]>)
    : {}
  for (const ns of namespaces)
    before[ns] = [...new Set([...(before[ns] ?? []), ...(review[ns] ?? [])])]
  writeFileSync(reviewPath, JSON.stringify(before, null, 2) + '\n')
  console.log(
    `Done. Review list: packages/i18n/review/${tag}.json.`,
  )
}

void main()
