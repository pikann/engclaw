/**
 * Ready-made dictionaries, downloaded only when asked. The catalog shipped with the app pins each
 * pack's revision, size and SHA-256, and the model download manager fetches it: resumable,
 * verified and installed in one step. A verified pack then moves into the dictionary library.
 */
import { join } from 'node:path'
import type { DictionaryPack, LearningLanguage } from '@engclaw/ipc-contract'
import { ModelManager, totalSize, type Catalog, type ModelManagerDeps } from '@engclaw/models'
import type { DictionaryLibrary } from './dictionary-library'

export class DictionaryPacks {
  private readonly manager: ModelManager
  private readonly active = new Set<string>()

  constructor(
    private readonly catalog: Catalog,
    private readonly library: DictionaryLibrary,
    deps: Pick<
      ModelManagerDeps,
      'fetch' | 'onProgress' | 'sleep' | 'freeSpace' | 'spaceMarginBytes'
    > & {
      /** Where downloads are staged; must be on the library's volume. */
      directory: string
    },
  ) {
    const { directory, onProgress, ...rest } = deps
    this.manager = new ModelManager({
      ...rest,
      catalog,
      modelsDir: () => directory,
      // "ready" is reported here, once the pack is in the library and can be used.
      onProgress: (e) => {
        if (e.phase !== 'ready') onProgress?.(e)
      },
    })
    this.report = (id, size) =>
      onProgress?.({ id, phase: 'ready', receivedBytes: size, totalBytes: size })
  }

  private readonly report: (id: string, size: number) => void

  private packs() {
    return this.catalog.models.flatMap((m) =>
      m.dictionary ? [{ model: m, pack: m.dictionary }] : [],
    )
  }

  list(language: LearningLanguage): DictionaryPack[] {
    const installed = new Map(this.library.list(language).map((d) => [d.id, d]))
    return this.packs()
      .filter(({ pack }) => pack.learningLanguage === language)
      .map(({ model, pack }) => {
        const have = installed.get(model.id)
        return {
          id: model.id,
          name: model.name,
          learningLanguage: pack.learningLanguage,
          targetLanguage: pack.targetLanguage,
          license: model.license,
          sizeBytes: totalSize(model),
          entries: pack.entries,
          installed: Boolean(have),
          updateAvailable: Boolean(have && have.version !== pack.version),
          downloading: this.active.has(model.id),
        }
      })
  }

  /** Downloads a pack, or its newer version, and puts it in the library in place of the old one. */
  async download(
    id: string,
    then: { makeDefault?: boolean; switchOff?: string[] } = {},
  ): Promise<void> {
    this.active.add(id)
    try {
      await this.manager.download(id)
      const status = await this.manager.status(id)
      const model = this.catalog.models.find((m) => m.id === id)!
      const { learningLanguage } = this.library.install(
        id,
        join(status.path!, model.files[0]!.path),
      )
      if (then.makeDefault) this.library.configure(learningLanguage, { action: 'default', id })
      for (const other of then.switchOff ?? [])
        this.library.configure(learningLanguage, { action: 'disable', id: other })
      await this.manager.remove(id)
      this.report(id, totalSize(model))
    } finally {
      this.active.delete(id)
    }
  }

  /** Stops a download; what has arrived is kept, so the next try resumes. */
  cancel(id: string): void {
    this.manager.cancel(id)
  }
}
