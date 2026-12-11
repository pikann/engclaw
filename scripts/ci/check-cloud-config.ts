/**
 * Release step: stop before building when a cloud identifier is missing or malformed. Without this the app would
 * ship with no sign-in and no error.
 */
import { IDENTIFIER_SHAPES } from '../../apps/desktop/src/main/engclaw/config'

for (const [name, shape] of Object.entries(IDENTIFIER_SHAPES)) {
  // Trimmed as the app trims it.
  const value = (process.env[name] ?? '').trim()
  if (shape.test(value)) continue
  const problem = value ? 'has the wrong shape' : 'is not set'
  console.log(`::error::${name} ${problem}. Fix the repository variable of the same name.`)
  process.exitCode = 1
}
