import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Catalog, type CatalogModel } from './catalog'
import { ModelManager } from './manager'

const read = (path: string): Catalog =>
  Catalog.parse(JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8')))

/** What release v0.4.1 pinned, and what this build pins. */
const released = read('./fixtures/models-v0.4.1.json')
const bundled = read('../../../apps/desktop/resources/models.json')

/** Stands in for a model file: equal real hashes give equal bytes, so "unchanged" stays true. */
const bytes = (realHash: string): Buffer => Buffer.from(realHash.repeat(8))
const sha = (b: Buffer): string => createHash('sha256').update(b).digest('hex')

/** The real catalog with every file shrunk to a few hundred bytes. */
const small = (catalog: Catalog): { catalog: Catalog; bodies: Map<string, Buffer> } => {
  const bodies = new Map<string, Buffer>()
  return {
    bodies,
    catalog: Catalog.parse({
      models: catalog.models.map((m) => ({
        ...m,
        files: m.files.map((f) => {
          const body = bytes(f.sha256)
          bodies.set(`${m.repo}/${f.path}`, body)
          return { path: f.path, size: body.length, sha256: sha(body) }
        }),
      })),
    }),
  }
}
const before = small(released)
const after = small(bundled)
const sizeOf = (m: CatalogModel): number => m.files.reduce((n, f) => n + f.size, 0)
const model = (catalog: Catalog, id: string): CatalogModel =>
  catalog.models.find((m) => m.id === id)!

let dir: string
let free: number
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'models-upgrade-'))
  free = 10 ** 9
})
afterEach(() => rm(dir, { recursive: true, force: true }))

/** Writes an install the way v0.4.1 left it. */
async function install(id: string, folder = dir, from = before): Promise<void> {
  const m = model(from.catalog, id)
  const root = join(folder, m.id, m.revision)
  for (const f of m.files) {
    await mkdir(dirname(join(root, f.path)), { recursive: true })
    await writeFile(join(root, f.path), from.bodies.get(`${m.repo}/${f.path}`)!)
  }
  await writeFile(
    join(root, '.engclaw-model.json'),
    JSON.stringify({ id: m.id, revision: m.revision, files: m.files }),
  )
}

const manager = (over: { catalog?: Catalog; offline?: boolean; broken?: string } = {}) =>
  new ModelManager({
    catalog: over.catalog ?? after.catalog,
    modelsDir: () => dir,
    fetch: async (url) => {
      if (over.offline) throw new Error('offline')
      const [repo, rest] = url.replace('https://huggingface.co/', '').split('/resolve/')
      const path = decodeURIComponent(rest!.split('/').slice(1).join('/'))
      if (over.broken === path) return new Response('no', { status: 500 })
      const body = after.bodies.get(`${repo}/${path}`)
      return body ? new Response(new Uint8Array(body)) : new Response('no', { status: 404 })
    },
    freeSpace: async () => free,
    sleep: async () => {},
    spaceMarginBytes: 0,
  })

const outdated = async (m: ModelManager) =>
  (await m.list()).filter((s) => s.updateAvailable).map((s) => s.id)

describe('upgrade from v0.4.1', () => {
  it('tells an English learner about the retired and the changed model, without a network', async () => {
    for (const id of ['phone', 'asr-en', 'tts-ref']) await install(id)
    const m = manager({ offline: true })

    expect(await m.status('phone')).toMatchObject({ state: 'ready', freedBytes: 0 })
    const stt = await m.status('stt-en')
    expect(stt).toMatchObject({
      state: 'not-installed',
      installedRevision: null,
      updateAvailable: true,
      replacesInstalled: true,
    })
    expect(stt.freedBytes).toBeGreaterThanOrEqual(sizeOf(model(before.catalog, 'asr-en')))
    const tts = await m.status('tts-ref')
    expect(tts).toMatchObject({
      state: 'not-installed',
      updateAvailable: true,
      replacesInstalled: false,
    })
    expect(tts.freedBytes).toBeGreaterThanOrEqual(sizeOf(model(before.catalog, 'tts-ref')))
    expect(await outdated(m)).toEqual(['stt-en', 'tts-ref'])
    // What a pending update will remove is not offered for deletion separately.
    expect(await m.unusedBytes()).toBe(0)
  })

  it('asks nothing of a Mandarin learner, whose model did not change', async () => {
    await install('asr-zh')
    const m = manager({ offline: true })
    expect(await m.status('asr-zh')).toMatchObject({
      state: 'ready',
      updateAvailable: false,
      freedBytes: 0,
    })
    expect(await outdated(m)).toEqual([])
  })

  it('replaces the old files once the new ones are verified', async () => {
    for (const id of ['phone', 'asr-en', 'tts-ref', 'asr-zh']) await install(id)
    const m = manager()
    await m.download('stt-en')
    await m.download('tts-ref')

    expect(await outdated(m)).toEqual([])
    expect((await readdir(dir)).sort()).toEqual(['asr-zh', 'phone', 'stt-en', 'tts-ref'])
    const tts = model(after.catalog, 'tts-ref')
    expect(existsSync(join(dir, 'tts-ref', tts.revision, 'onnx', 'model.onnx'))).toBe(false)
  })

  it('keeps the old files after a failed update, and resumes it', async () => {
    for (const id of ['asr-en', 'tts-ref']) await install(id)
    const old = model(before.catalog, 'tts-ref')
    const oldFile = join(dir, 'tts-ref', old.revision, 'onnx', 'model.onnx')

    const failing = manager({ broken: 'onnx/model_quantized.onnx' })
    await expect(failing.download('tts-ref')).rejects.toMatchObject({ code: 'NETWORK' })
    expect(existsSync(oldFile)).toBe(true)
    expect((await failing.status('tts-ref')).updateAvailable).toBe(true)

    await manager().download('tts-ref')
    expect((await manager().status('tts-ref')).state).toBe('ready')
    expect(existsSync(oldFile)).toBe(false)
  })

  it('discards a partial download without touching the installed version', async () => {
    await install('tts-ref')
    const m = manager({ broken: 'onnx/model_quantized.onnx' })
    await expect(m.download('tts-ref')).rejects.toThrow()
    const revision = model(after.catalog, 'tts-ref').revision
    const partial = join(dir, 'tts-ref', `${revision}.partial`)
    expect(existsSync(partial)).toBe(true)

    await m.discard('tts-ref')
    expect(existsSync(partial)).toBe(false)
    expect((await m.status('tts-ref')).updateAvailable).toBe(true)
  })

  it('removes the old files first only when asked, keeping the partial download', async () => {
    for (const id of ['phone', 'asr-en', 'tts-ref']) await install(id)
    free = 1
    const m = manager()
    await expect(m.download('stt-en')).rejects.toMatchObject({ code: 'DISK_SPACE' })
    expect(existsSync(join(dir, 'asr-en'))).toBe(true)
    const revision = model(after.catalog, 'tts-ref').revision
    const partial = join(dir, 'tts-ref', `${revision}.partial`)
    await mkdir(partial, { recursive: true })

    await m.removeOld(['stt-en', 'tts-ref', 'phone'])

    expect(existsSync(join(dir, 'asr-en'))).toBe(false)
    expect(existsSync(join(dir, 'tts-ref', revision))).toBe(false)
    expect(existsSync(partial)).toBe(true)
    // A model that is up to date is left alone.
    expect((await m.status('phone')).state).toBe('ready')
    expect(await m.status('stt-en')).toMatchObject({ updateAvailable: false, freedBytes: 0 })
  })

  it('works the same in a models folder the user chose, and touches nothing else there', async () => {
    await install('asr-en')
    await mkdir(join(dir, 'photos', 'holiday'), { recursive: true })
    await writeFile(join(dir, 'photos', 'holiday', 'sea.jpg'), 'sea')
    await mkdir(join(dir, 'asr-en', 'my-notes'))
    await writeFile(join(dir, 'asr-en', 'my-notes', 'todo.txt'), 'keep')

    const m = manager()
    expect(await m.unusedBytes()).toBe(0)
    await m.download('stt-en')
    await m.removeUnused()

    expect(await readdir(join(dir, 'asr-en'))).toEqual(['my-notes'])
    expect(existsSync(join(dir, 'photos', 'holiday', 'sea.jpg'))).toBe(true)
  })

  it('finds retired models that no replacement names, and deletes them on request', async () => {
    await install('asr-en')
    await install('phone')
    const forgetful = Catalog.parse({
      models: after.catalog.models.map((m) => ({ ...m, replaces: undefined })),
    })
    const m = manager({ catalog: forgetful })
    expect((await m.status('stt-en')).replacesInstalled).toBe(false)
    expect(await m.unusedBytes()).toBeGreaterThanOrEqual(sizeOf(model(before.catalog, 'asr-en')))

    await m.removeUnused()

    expect((await readdir(dir)).sort()).toEqual(['phone'])
    expect(await m.unusedBytes()).toBe(0)
  })

  it('never offers to delete installs when the catalog is empty, as after a failed load', async () => {
    await install('phone')
    await install('asr-en')
    const m = manager({ catalog: Catalog.parse({ models: [] }) })
    expect(await m.unusedBytes()).toBe(0)
    await m.removeUnused()
    expect((await readdir(dir)).sort()).toEqual(['asr-en', 'phone'])
  })

  it('leaves an empty folder it did not fill when discarding a partial download that was never made', async () => {
    await mkdir(join(dir, 'tts-ref'))
    await manager().discard('tts-ref')
    expect(existsSync(join(dir, 'tts-ref'))).toBe(true)
  })

  it('still removes the model folder it emptied', async () => {
    const revision = model(after.catalog, 'tts-ref').revision
    await mkdir(join(dir, 'tts-ref', `${revision}.partial`), { recursive: true })
    await manager().discard('tts-ref')
    expect(existsSync(join(dir, 'tts-ref'))).toBe(false)
  })
})

describe('upgrade from v0.5.0 to the male practice voice (ENGC-237)', () => {
  const released = small(read('./fixtures/models-v0.5.0.json'))

  it('leaves the installed reference voice ready: nothing is downloaded again, even offline', async () => {
    const old = model(released.catalog, 'tts-ref')
    await install('tts-ref', dir, released)
    const m = manager({ offline: true })
    expect(await m.status('tts-ref')).toMatchObject({
      state: 'ready',
      revision: old.revision,
      updateAvailable: false,
    })
    // The male voice pack ships with the app instead of being one of the model's files.
    expect(model(bundled, 'tts-ref').files.map((f) => f.path)).not.toContain(
      'voices/am_michael.bin',
    )
  })
})
