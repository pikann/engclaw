import type { LlmSource } from '@engclaw/ipc-contract'
import type { ProviderConfig } from './provider'

/** What the AI features use: Engclaw AI, the saved custom provider, or nothing. */
export type ActiveProvider = 'none' | 'custom' | 'engclaw'

/** The model name the Engclaw gateway expects; the server picks the real model. */
export const ENGCLAW_MODEL = 'engclaw'

export interface ResolverDeps {
  /** The saved custom provider (never changed by signing in or out). */
  custom: () => ProviderConfig | null
  /** The switch in app settings. */
  source: () => LlmSource
  /** Engclaw AI endpoint and token, only while signed in; null otherwise. */
  engclaw: () => Pick<ProviderConfig, 'baseUrl' | 'auth' | 'refresh'> | null
}

/**
 * The one place that decides which provider every AI feature (Converse, Ask the agent, translation,
 * grammar, flashcard writers) uses. Signed in with the switch on: Engclaw. Otherwise the saved
 * custom provider, or none. Signing out never touches the saved custom provider.
 */
export class LlmProviderResolver {
  constructor(private readonly deps: ResolverDeps) {}

  active(): ActiveProvider {
    if (this.deps.source() === 'engclaw' && this.deps.engclaw() !== null) return 'engclaw'
    return this.deps.custom() !== null ? 'custom' : 'none'
  }

  resolve(): ProviderConfig | null {
    if (this.deps.source() === 'engclaw') {
      const engclaw = this.deps.engclaw()
      if (engclaw) {
        return {
          baseUrl: engclaw.baseUrl,
          model: ENGCLAW_MODEL,
          apiKey: '',
          headers: [],
          auth: engclaw.auth,
          refresh: engclaw.refresh,
        }
      }
    }
    return this.deps.custom()
  }
}
