import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * A small dictionary pack. Written with Bun's SQLite: the app's native module is built for
 * Electron's Node, and the specs run in another.
 */
export function buildPack(
  directory: string,
  version: string,
  definition: string,
  word = 'water',
): Buffer {
  const output = join(directory, `built-${version}.sqlite`)
  const root = join(__dirname, '../../../..')
  execFileSync('bun', [join(__dirname, 'build-pack.ts'), output, version, definition, word], {
    cwd: root,
  })
  return readFileSync(output)
}
