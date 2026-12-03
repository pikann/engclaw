// Localises the Info.plist texts macOS shows itself (the microphone permission prompt). The text
// comes from each interface language's main.json, so a new translation is picked up without editing
// this file. macOS reads it from <language>.lproj/InfoPlist.strings and falls back to the English
// value in Info.plist (electron-builder.yml, mac.extendInfo).
const { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } = require('node:fs')
const path = require('node:path')

const DEFAULT_LOCALES_DIR = path.join(__dirname, '../../../packages/i18n/locales')

/** One `"key" = "value";` line of a .strings file. */
function stringsLine(key, value) {
  const escape = (s) => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n')
  return `"${escape(key)}" = "${escape(value)}";\n`
}

/** Writes InfoPlist.strings into `resourcesDir` for every language that translates the text. */
function writeMicrophoneStrings(resourcesDir, localesDir = DEFAULT_LOCALES_DIR) {
  for (const tag of readdirSync(localesDir)) {
    const file = path.join(localesDir, tag, 'main.json')
    if (!existsSync(file)) continue
    const text = JSON.parse(readFileSync(file, 'utf8')).permission?.microphone
    if (!text) continue
    // macOS (and Electron) name these folders with an underscore: pt_BR.lproj, zh_CN.lproj.
    const dir = path.join(resourcesDir, `${tag.replace('-', '_')}.lproj`)
    mkdirSync(dir, { recursive: true })
    writeFileSync(
      path.join(dir, 'InfoPlist.strings'),
      stringsLine('NSMicrophoneUsageDescription', text),
    )
  }
}

module.exports = { stringsLine, writeMicrophoneStrings }
