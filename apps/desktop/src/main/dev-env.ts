import { app } from 'electron'
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseDevEnv } from './dev-env-parse'

// An unpackaged run (`bun run dev`) reads `ENGCLAW_*` settings from a git-ignored `.env` file,
// so the Engclaw cloud address does not have to be typed on every start. Imported before the
// handlers that read process.env. A release build never reads a file; the real environment wins.
// An explicit --user-data-dir (the e2e tests) means a controlled run, so the file is not read.
if (!app.isPackaged && !app.commandLine.hasSwitch('user-data-dir')) {
  const appDir = app.getAppPath()
  for (const dir of [appDir, resolve(appDir, '../..')]) {
    const file = join(dir, '.env')
    if (!existsSync(file)) continue
    for (const [key, value] of Object.entries(parseDevEnv(readFileSync(file, 'utf8')))) {
      if (process.env[key] === undefined) process.env[key] = value
    }
  }
}
