/* global fetch, URL, Buffer, console */
// Fetches the voice packs (Kokoro-82M, Apache-2.0) that ship in the installer: the male practice
// voice, so an installed reference voice model never has to be downloaded again for it (ENGC-237),
// and the voices apps on the Local API may ask for (ENGC-378). Pinned to the same revision as the
// `tts-ref` model and checked by SHA-256.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const { revision, packs } = JSON.parse(readFileSync(new URL('packs.json', import.meta.url), 'utf8'))
const source = `https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/${revision}/voices`
const folder = fileURLToPath(new URL('../../apps/desktop/resources/voices/', import.meta.url))
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')

mkdirSync(folder, { recursive: true })
for (const [voice, sha256] of Object.entries(packs)) {
  const name = `${voice}.bin`
  const target = `${folder}${name}`
  if (existsSync(target) && hash(readFileSync(target)) === sha256) continue
  const res = await fetch(`${source}/${name}`)
  if (!res.ok) throw new Error(`could not download ${name}: HTTP ${res.status}`)
  const bytes = Buffer.from(await res.arrayBuffer())
  if (hash(bytes) !== sha256) throw new Error(`${name}: checksum mismatch`)
  writeFileSync(`${target}.part`, bytes)
  renameSync(`${target}.part`, target)
  console.log(`fetched ${name}`)
}
