import type Database from 'better-sqlite3'
import { EMPTY_REGISTRY, type RegistryState } from '@engclaw/dictionary'
import { AppSettings, type LearningLanguage } from '@engclaw/ipc-contract'

/** Key/value app preferences in SQLite; unknown or invalid stored values fall back to defaults. */
export class SettingsStore {
  constructor(private readonly db: Database.Database) {}

  get(): AppSettings {
    const rows = this.db.prepare('SELECT key, value FROM settings').all() as {
      key: string
      value: string
    }[]
    const stored: Record<string, unknown> = {}
    for (const { key, value } of rows) {
      try {
        stored[key] = JSON.parse(value)
      } catch {
        // ignore a corrupt value; the default applies
      }
    }
    const parsed = AppSettings.safeParse(stored)
    return parsed.success ? parsed.data : AppSettings.parse({})
  }

  update(patch: Partial<AppSettings>): AppSettings {
    const put = this.db.prepare(
      'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    )
    this.db.transaction(() => {
      for (const [k, v] of Object.entries(patch)) if (v !== undefined) put.run(k, JSON.stringify(v))
    })()
    return this.get()
  }

  /** The dictionaries in use for a learning language; kept beside the preferences. */
  dictionaries(language: LearningLanguage): RegistryState {
    const row = this.db
      .prepare('SELECT value FROM settings WHERE key = ?')
      .get(`dictionaries.${language}`) as { value: string } | undefined
    try {
      const value = JSON.parse(row?.value ?? 'null') as Partial<RegistryState> | null
      const ids = (list: unknown) =>
        Array.isArray(list) ? list.filter((id): id is string => typeof id === 'string') : []
      return {
        order: ids(value?.order),
        disabled: ids(value?.disabled),
        defaultId: typeof value?.defaultId === 'string' ? value.defaultId : null,
      }
    } catch {
      return EMPTY_REGISTRY
    }
  }

  setDictionaries(language: LearningLanguage, state: RegistryState): void {
    this.db
      .prepare(
        'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      )
      .run(`dictionaries.${language}`, JSON.stringify(state))
  }

  clear(): void {
    this.db.prepare('DELETE FROM settings').run()
  }
}
