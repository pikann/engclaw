import { app } from 'electron'
import { appendFileSync, mkdirSync, statSync, renameSync } from 'node:fs'
import { join } from 'node:path'

const MAX_BYTES = 1_000_000

/** Appends to `<logs>/<name>` (rotated to `.old` past 1 MB); never throws. */
export function appendAppLog(name: string, text: string): void {
  try {
    const dir = app.getPath('logs')
    mkdirSync(dir, { recursive: true })
    const file = join(dir, name)
    try {
      if (statSync(file).size > MAX_BYTES) renameSync(file, `${file}.old`)
    } catch {
      // no log yet
    }
    appendFileSync(file, `${new Date().toISOString()} ${text}`)
  } catch {
    // logging must never break the app
  }
}

/** Appends to `<logs>/inference.log`; never throws. */
export function appendInferenceLog(text: string): void {
  appendAppLog('inference.log', text)
}
