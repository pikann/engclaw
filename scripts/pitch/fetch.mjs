/* global fetch, URL, Buffer, console */
// Fetches the SwiftF0 pitch model (MIT, see apps/desktop/resources/pitch/LICENSE) that ships in the
// installer, from the project's published Python package. Model weights are never committed; both the
// package and the model inside it are checked by SHA-256. Nothing from the package is run.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { unzipEntry } from './unzip.mjs'

// swift-f0 0.3.0 (https://pypi.org/project/swift-f0/0.3.0/)
const URL_ =
  'https://files.pythonhosted.org/packages/07/21/ac6c76119a776e4281da61e22828f992bb2e34b74edfcd3987dca97a6180/swift_f0-0.3.0-py3-none-any.whl'
const WHEEL_SHA256 = 'd7240c7c94b1d3e8f0e0cd2701b79be89a0f23a19cd5f944895a6518ecad72f3'
const ENTRY = 'swift_f0/model.onnx'
const SHA256 = '6385e8c2ebc3872e82c9ff5946228de44cd3be77a750ea53698b7dbfe94b0a22'
const NAME = 'swiftf0.onnx'
const target = fileURLToPath(new URL(`../../apps/desktop/resources/pitch/${NAME}`, import.meta.url))
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
const checked = (bytes, expected, what) => {
  if (hash(bytes) !== expected) throw new Error(`${what}: checksum mismatch`)
  return bytes
}

if (!existsSync(target) || hash(readFileSync(target)) !== SHA256) {
  const res = await fetch(URL_)
  if (!res.ok) throw new Error(`could not download ${NAME}: HTTP ${res.status}`)
  const wheel = checked(Buffer.from(await res.arrayBuffer()), WHEEL_SHA256, 'swift-f0 package')
  const model = checked(unzipEntry(wheel, ENTRY), SHA256, NAME)
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(`${target}.part`, model)
  renameSync(`${target}.part`, target)
  console.log(`fetched ${NAME}`)
}
