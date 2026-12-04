/* global fetch, URL, Buffer, console */
// Fetches the voice pack of the male practice voice (Kokoro-82M, Apache-2.0) that ships in the
// installer, so an installed reference voice model never has to be downloaded again for it
// (ENGC-237). Pinned to the same revision as the `tts-ref` model and checked by SHA-256.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const NAME = 'am_michael.bin'
const REVISION = '1939ad2a8e416c0acfeecc08a694d14ef25f2231'
const URL_ = `https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/${REVISION}/voices/${NAME}`
const SHA256 = '1d1f21dd8da39c30705cd4c75d039d265e9bc4a2a93ed09bc9e1b1225eb95ba1'
const target = fileURLToPath(
  new URL(`../../apps/desktop/resources/voices/${NAME}`, import.meta.url),
)
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')

if (!existsSync(target) || hash(readFileSync(target)) !== SHA256) {
  const res = await fetch(URL_)
  if (!res.ok) throw new Error(`could not download ${NAME}: HTTP ${res.status}`)
  const bytes = Buffer.from(await res.arrayBuffer())
  if (hash(bytes) !== SHA256) throw new Error(`${NAME}: checksum mismatch`)
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(`${target}.part`, bytes)
  renameSync(`${target}.part`, target)
  console.log(`fetched ${NAME}`)
}
