/**
 * Localised surfaces outside the app window (ENGC-142): the Windows installer, the macOS microphone
 * permission prompt and the translated README files.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = join(__dirname, '..')
const desktop = join(root, 'apps/desktop')
const locales = join(root, 'packages/i18n/locales')
const requireDesktop = createRequire(join(desktop, 'package.json'))
const builderLib = dirname(
  createRequire(requireDesktop.resolve('electron-builder')).resolve('app-builder-lib/package.json'),
)
const requireBuilder = createRequire(join(builderLib, 'package.json'))

const config = requireBuilder('js-yaml').load(
  readFileSync(join(desktop, 'electron-builder.yml'), 'utf8'),
) as {
  nsis?: { installerLanguages?: string[] }
  mac: { extendInfo: { NSMicrophoneUsageDescription: string } }
}

/** English, Vietnamese and the wave 1 languages: tag, NSIS language, macOS resource folder. */
const SURFACES = [
  ['en', 'en_US', 'en'],
  ['vi', 'vi_VN', 'vi'],
  ['es', 'es_ES', 'es'],
  ['pt-BR', 'pt_BR', 'pt_BR'],
  ['fr', 'fr_FR', 'fr'],
  ['de', 'de_DE', 'de'],
  ['it', 'it_IT', 'it'],
  ['pl', 'pl_PL', 'pl'],
  ['ru', 'ru_RU', 'ru'],
  ['uk', 'uk_UA', 'uk'],
  ['tr', 'tr_TR', 'tr'],
  ['id', 'id_ID', 'id'],
  ['zh-CN', 'zh_CN', 'zh_CN'],
  ['zh-TW', 'zh_TW', 'zh_TW'],
  ['ja', 'ja_JP', 'ja'],
  ['ko', 'ko_KR', 'ko'],
] as const

const microphoneText = (tag: string): string | undefined =>
  JSON.parse(readFileSync(join(locales, tag, 'main.json'), 'utf8')).permission?.microphone

describe('Windows installer languages', () => {
  const { LangConfigurator, createAddLangsMacro } = requireBuilder('./out/targets/nsis/nsisLang.js')
  const configured = new LangConfigurator(config.nsis ?? {})

  it.each(SURFACES)('offers %s', (_tag, nsis) => {
    expect(config.nsis?.installerLanguages).toContain(nsis)
    expect(configured.langs).toContain(nsis)
  })

  it('names every configured language in a way NSIS knows', () => {
    const lines: string[] = []
    createAddLangsMacro(
      { macro: (_name: string, body: string[]) => lines.push(...body) },
      configured,
    )
    expect(lines).toHaveLength(configured.langs.length)
    expect(lines).toContain('!insertmacro MUI_LANGUAGE "Indonesian"')
  })

  it('keeps English first, the fallback for any other system language', () => {
    expect(config.nsis?.installerLanguages?.[0]).toBe('en_US')
  })
})

describe('macOS microphone permission text', () => {
  const { writeMicrophoneStrings, stringsLine } = requireDesktop('./build/mac-localizations.cjs')
  const out = mkdtempSync(join(tmpdir(), 'engclaw-lproj-'))
  writeMicrophoneStrings(out, locales)

  it('matches the English default in the Info.plist', () => {
    expect(config.mac.extendInfo.NSMicrophoneUsageDescription).toBe(microphoneText('en'))
  })

  it.each(SURFACES)('is localised for %s', (tag, _nsis, lproj) => {
    const text = microphoneText(tag)
    expect(text).toBeTruthy()
    if (tag !== 'en') expect(text).not.toBe(microphoneText('en'))
    const file = join(out, `${lproj}.lproj`, 'InfoPlist.strings')
    expect(readFileSync(file, 'utf8')).toBe(stringsLine('NSMicrophoneUsageDescription', text))
  })

  it('writes nothing for a language without a translation', () => {
    const untranslated = readdirSync(locales).filter(
      (tag) => existsSync(join(locales, tag, 'main.json')) && !microphoneText(tag),
    )
    for (const tag of untranslated)
      expect(existsSync(join(out, `${tag.replace('-', '_')}.lproj`))).toBe(false)
  })

  it('escapes quotes, backslashes and line breaks', () => {
    expect(stringsLine('K', 'a "b" \\ c\nd')).toBe('"K" = "a \\"b\\" \\\\ c\\nd";\n')
  })

  it.runIf(process.platform === 'darwin')('writes files macOS can parse', () => {
    for (const [tag, , lproj] of SURFACES) {
      const json = execFileSync('plutil', [
        '-convert',
        'json',
        '-o',
        '-',
        join(out, `${lproj}.lproj`, 'InfoPlist.strings'),
      ])
      expect(JSON.parse(String(json)).NSMicrophoneUsageDescription).toBe(microphoneText(tag))
    }
  })

  it('is written into the app by the afterPack hook before the app is signed', () => {
    const hook = readFileSync(join(desktop, 'build/after-pack.cjs'), 'utf8')
    expect(hook).toMatch(/electronPlatformName === 'darwin'[\s\S]*writeMicrophoneStrings\(/)
    expect(hook.indexOf('writeMicrophoneStrings(packager')).toBeLessThan(
      hook.indexOf('await flipFuses('),
    )
  })
})

describe('translated README files', () => {
  const main = readFileSync(join(root, 'README.md'), 'utf8')
  const translated = SURFACES.map(([tag]) => tag).filter((tag) => tag !== 'en')

  it.each(translated)('%s exists and is linked from the main README', (tag) => {
    const path = `docs/readme/README.${tag}.md`
    expect(existsSync(join(root, path))).toBe(true)
    expect(main).toContain(`(${path})`)
  })

  it.each(translated)('%s has only relative links that resolve', (tag) => {
    const file = join(root, `docs/readme/README.${tag}.md`)
    const text = readFileSync(file, 'utf8')
    const targets = [...text.matchAll(/(?:\]\(|(?:src|href)=")([^)"#][^)"]*)/g)]
      .map((m) => m[1]!)
      .filter((t) => !/^[a-z]+:/i.test(t))
    expect(targets.length).toBeGreaterThan(3)
    for (const target of targets)
      expect(existsSync(resolve(dirname(file), target.split('#')[0]!)), target).toBe(true)
    expect(text).toContain('(../../README.md)')
  })
})
