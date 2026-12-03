/**
 * The dictionary step of setup: installed dictionaries and packs still to download, chosen in one
 * list. Choices about installed ones apply at once; those about a pack wait for its download.
 */
import type { DictionaryPack, InstalledDictionary } from '@engclaw/ipc-contract'
import { isForReader } from '@/lib/dictionary-packs'

export interface Choice {
  /** Packs to download. */
  chosen: string[]
  /** The pack that becomes the default when it arrives. */
  preferred: string | null
  /** Installed dictionaries to switch off once a download can take their place. */
  off: string[]
}

export type Row = { id: string; on: boolean; isDefault: boolean } & (
  | { installed: InstalledDictionary; pack?: undefined }
  | { pack: DictionaryPack; installed?: undefined }
)

/** At first the pack for the reader's language is on; the built-in dictionary stays the default. */
export function initialChoice(packs: readonly DictionaryPack[], interfaceLanguage: string): Choice {
  const mine = packs.find((p) => !p.installed && isForReader(p, interfaceLanguage))
  return { chosen: mine ? [mine.id] : [], preferred: null, off: [] }
}

/** The listed rows: the reader's pack and the chosen ones first, then what is installed. */
export function stepRows(
  installed: readonly InstalledDictionary[],
  packs: readonly DictionaryPack[],
  choice: Choice,
  interfaceLanguage: string,
): Row[] {
  const pending = packs.filter(
    (p) => !p.installed && (choice.chosen.includes(p.id) || isForReader(p, interfaceLanguage)),
  )
  const rows = [
    ...pending.map((pack) => ({ id: pack.id, pack, on: choice.chosen.includes(pack.id) })),
    ...installed.map((d) => ({
      id: d.id,
      installed: d,
      on: d.enabled && !choice.off.includes(d.id),
    })),
  ]
  const on = rows.filter((r) => r.on)
  const defaultId = (
    on.find((r) => r.id === choice.preferred) ??
    on.find((r) => 'installed' in r && r.installed.isDefault) ??
    on[0]
  )?.id
  return rows.map((r) => ({ ...r, isDefault: r.id === defaultId }))
}

export const isOnlyOne = (rows: readonly Row[], id: string): boolean =>
  !rows.some((r) => r.on && r.id !== id)

export interface Change {
  choice: Choice
  /** What to tell the registry now. */
  registry?: { action: 'enable' | 'disable' | 'default'; id: string }
}

export function makeDefault(rows: readonly Row[], choice: Choice, id: string): Change {
  const row = rows.find((r) => r.id === id)
  if (!row) return { choice }
  if (row.pack) return { choice: { ...choice, preferred: id } }
  return { choice: { ...choice, preferred: null }, registry: { action: 'default', id } }
}

export function toggle(rows: readonly Row[], choice: Choice, id: string, on: boolean): Change {
  const row = rows.find((r) => r.id === id)
  if (!row || (!on && isOnlyOne(rows, id))) return { choice }
  // Switching off the default passes it to the next one in use, in list order.
  const at = rows.indexOf(row)
  const next = [...rows.slice(at + 1), ...rows.slice(0, at)].find((r) => r.on)
  const preferred = !on && row.isDefault ? (next?.pack ? next.id : null) : choice.preferred
  if (row.pack) {
    const chosen = choice.chosen.filter((c) => c !== id)
    const registry =
      !on && row.isDefault && next?.installed
        ? ({ action: 'default', id: next.id } as const)
        : undefined
    return { choice: { ...choice, chosen: on ? [...chosen, id] : chosen, preferred }, registry }
  }
  const off = choice.off.filter((o) => o !== id)
  if (on) return { choice: { ...choice, off }, registry: { action: 'enable', id } }
  // The registry keeps one installed dictionary in use: the last one waits for a download.
  const another = rows.some((r) => r.installed && r.on && r.id !== id)
  return another
    ? { choice: { ...choice, off, preferred }, registry: { action: 'disable', id } }
    : { choice: { ...choice, off: [...off, id], preferred } }
}

/** What one press of the download button asks for. */
export function downloadsFor(rows: readonly Row[], choice: Choice) {
  return rows.flatMap((r) =>
    r.pack && r.on
      ? [{ id: r.id, makeDefault: r.isDefault, switchOff: choice.off, bytes: r.pack.sizeBytes }]
      : [],
  )
}
