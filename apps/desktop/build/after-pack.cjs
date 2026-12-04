// electron-builder afterPack hook: checks that the bundled models were packaged, localises the macOS
// permission prompt, then flips Electron fuses on the packaged binary (Architecture §6).
const { existsSync } = require('node:fs')
const path = require('node:path')
const { flipFuses, FuseVersion, FuseV1Options } = require('@electron/fuses')
const { writeMicrophoneStrings } = require('./mac-localizations.cjs')

/** Keep in sync with tests/security.test.ts, which asserts these values. */
exports.fuses = {
  version: FuseVersion.V1,
  resetAdHocDarwinSignature: true,
  [FuseV1Options.RunAsNode]: false,
  [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
  [FuseV1Options.EnableNodeCliInspectArguments]: false,
  [FuseV1Options.EnableCookieEncryption]: true,
  [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
  [FuseV1Options.OnlyLoadAppFromAsar]: true,
  [FuseV1Options.GrantFileProtocolExtraPrivileges]: false,
}

/** Models that ship in the installer, with the script that fetches each. */
const BUNDLED_MODELS = [
  // Without it the app would silently fall back to loudness-only auto-stop.
  { file: ['vad', 'silero_vad_16k_op15.onnx'], name: 'speech detector', script: 'vad' },
  // Without it pitch charts, intonation scores and word stress fail.
  { file: ['pitch', 'swiftf0.onnx'], name: 'pitch model', script: 'pitch' },
  // Without it the male practice voice cannot speak or score.
  { file: ['voices', 'am_michael.bin'], name: 'male practice voice', script: 'voice' },
]

/** The models are fetched before packaging, not committed, so a build that lacks one fails. */
function assertBundledModels(resourcesDir) {
  for (const { file, name, script } of BUNDLED_MODELS) {
    const model = path.join(resourcesDir, ...file)
    if (!existsSync(model))
      throw new Error(`${name} missing from the app (${model}): run \`bun run ${script}\` first`)
  }
}
exports.assertBundledModels = assertBundledModels

exports.default = async function afterPack(context) {
  const { appOutDir, packager, electronPlatformName } = context
  assertBundledModels(packager.getResourcesDir(appOutDir))
  // Before signing, which seals the bundle's resources.
  if (electronPlatformName === 'darwin') writeMicrophoneStrings(packager.getResourcesDir(appOutDir))
  const name = packager.appInfo.productFilename
  const binary =
    electronPlatformName === 'darwin'
      ? path.join(appOutDir, `${name}.app`)
      : electronPlatformName === 'win32'
        ? path.join(appOutDir, `${name}.exe`)
        : path.join(appOutDir, packager.executableName)
  await flipFuses(binary, exports.fuses)
}
