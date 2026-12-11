import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { z } from 'zod'
import type { Cipher } from '../llm/config-store'

const Session = z.object({ refreshToken: z.string().min(1), email: z.string().nullable() })
export type StoredSession = z.infer<typeof Session>

/**
 * The refresh token (and the email shown in the UI) as one encrypted blob. There is no unencrypted
 * fallback: when the OS cannot encrypt, saving is refused.
 */
export class EngclawSessionStore {
  constructor(
    private readonly file: string,
    private readonly cipher: Cipher,
  ) {}

  get secureStorage(): boolean {
    return this.cipher.available()
  }

  load(): StoredSession | null {
    try {
      const env = JSON.parse(readFileSync(this.file, 'utf8')) as { v?: number; blob?: string }
      if (env.v !== 1 || typeof env.blob !== 'string') return null
      const parsed = Session.safeParse(
        JSON.parse(this.cipher.decrypt(Buffer.from(env.blob, 'base64'))),
      )
      return parsed.success ? parsed.data : null
    } catch {
      return null
    }
  }

  save(session: StoredSession): void {
    if (!this.cipher.available()) throw new Error('secure storage unavailable')
    const blob = this.cipher.encrypt(JSON.stringify(session)).toString('base64')
    mkdirSync(dirname(this.file), { recursive: true })
    writeFileSync(this.file, JSON.stringify({ v: 1, blob }), { mode: 0o600 })
  }

  clear(): void {
    rmSync(this.file, { force: true })
  }
}
