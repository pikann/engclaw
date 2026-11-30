/** The bundled pitch model on plain onnxruntime-node, for tests (the app loads it through `sessions`). */
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { loadSwiftF0, type PitchTracker } from './pitch'

const require = createRequire(new URL('../../package.json', import.meta.url))
export const ort = require('onnxruntime-node') as typeof import('onnxruntime-node')
export const PITCH_MODEL = fileURLToPath(
  new URL('../../resources/pitch/swiftf0.onnx', import.meta.url),
)

export const loadBundledPitch = (): Promise<PitchTracker> =>
  loadSwiftF0(PITCH_MODEL, async (path, providers = ['cpu']) => ({
    ort,
    session: await ort.InferenceSession.create(path, { executionProviders: providers }),
  }))
