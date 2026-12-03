import type {
  DictionaryImportError,
  DictionaryImportPhase,
  DictionaryImportPreview,
} from '@engclaw/ipc-contract'
import type { StagedFile } from './common'
import type { ImportChoice } from './pipeline'

export type WorkerTask =
  | { kind: 'inspect'; paths: string[]; workDirectory: string }
  | {
      kind: 'write'
      files: StagedFile[]
      workDirectory: string
      output: string
      choice: ImportChoice
    }

export type WorkerMessage =
  | { type: 'progress'; phase: DictionaryImportPhase; done: number; total: number }
  | { type: 'inspected'; files: StagedFile[]; preview: DictionaryImportPreview }
  | { type: 'imported'; entries: number }
  | { type: 'failed'; code: DictionaryImportError; message: string }
