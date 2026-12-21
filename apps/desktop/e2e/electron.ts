import { _electron, test, type ElectronApplication } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'

type LaunchOptions = Parameters<typeof _electron.launch>[0]

/**
 * `_electron` with a retrying `launch`: on CI the Electron binary is occasionally still locked by
 * the previous test's process (ETXTBSY on Linux, "used by another process" on Windows).
 */
const FAKE_AUDIO = '--use-file-for-fake-audio-capture='

/**
 * Chromium opens the fake-mic file exclusively on Windows, so parallel workers sharing one wav
 * fail with "used by another process". Give every launch its own copy.
 */
function withPrivateAudio(options: LaunchOptions): LaunchOptions {
  if (!options?.args?.some((a) => a.startsWith(FAKE_AUDIO))) return options
  // Without the sandbox flag macOS's audio service cannot open the file and the fake mic is silent.
  const args = options.args.includes('--no-sandbox')
    ? options.args
    : [...options.args, '--no-sandbox']
  options = { ...options, args }
  const dir = mkdtempSync(join(tmpdir(), 'engclaw-e2e-audio-'))
  return {
    ...options,
    args: (options.args ?? []).map((a) => {
      if (!a.startsWith(FAKE_AUDIO)) return a
      const src = a.slice(FAKE_AUDIO.length)
      const dest = join(dir, basename(src))
      copyFileSync(src, dest)
      return FAKE_AUDIO + dest
    }),
  }
}

/**
 * Kills an app that outlives its test. A test that times out never closes its app, and one that
 * will not quit (seen on Windows) then runs out the worker's teardown timeout, which fails the whole
 * run even when the retry passes. The grace period ends well inside that teardown timeout.
 */
function killIfLeftOver(app: ElectronApplication): ElectronApplication {
  const child = app.process()
  const timer = setTimeout(() => {
    try {
      // Windows needs the whole tree: a surviving child process keeps the app's pipes open.
      if (process.platform === 'win32')
        execFileSync('taskkill', ['/pid', String(child.pid), '/T', '/F'])
      else child.kill('SIGKILL')
    } catch {
      // It exited in the meantime.
    }
  }, test.info().timeout + 15_000)
  timer.unref()
  child.once('exit', () => clearTimeout(timer))
  return app
}

/**
 * Plays into a silent fake output. On a developer's machine the apps would otherwise open and close
 * the real speakers on every test, and Bluetooth headphones go silent for seconds while they do.
 * Set E2E_HEADED=1 to hear the app.
 */
function withSilentOutput(options: LaunchOptions): LaunchOptions {
  if (process.env['E2E_HEADED']) return options
  return { ...options, args: [...(options?.args ?? []), '--disable-audio-output'] }
}

export const electron = {
  async launch(options?: LaunchOptions): Promise<ElectronApplication> {
    for (let attempt = 1; ; attempt++) {
      try {
        return killIfLeftOver(await _electron.launch(withSilentOutput(withPrivateAudio(options))))
      } catch (e) {
        if (attempt >= 5 || !/ETXTBSY|used by another process|failed to launch/i.test(String(e)))
          throw e
        await new Promise((r) => setTimeout(r, 1000 * attempt))
      }
    }
  },
}
