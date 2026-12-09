/**
 * The `KEY=value` lines of a `.env` file. Only `ENGCLAW_*` names are taken, so the file cannot
 * change anything else in the process. Blank lines and `#` comments are ignored; a value may be
 * quoted; a trailing ` # comment` after an unquoted value is dropped.
 */
export function parseDevEnv(text: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const raw of text.split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?(ENGCLAW_[A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(raw)
    if (!m) continue
    let value = m[2]!
    const quote = value[0]
    if ((quote === '"' || quote === "'") && value.length >= 2 && value.endsWith(quote)) {
      value = value.slice(1, -1)
    } else {
      value = value.replace(/\s+#.*$/, '')
    }
    // An empty value is "not set", so a blank template line cannot disable a default.
    if (value !== '') out[m[1]!] = value
  }
  return out
}
