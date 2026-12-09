import { describe, expect, it } from 'vitest'
import type { LlmSource } from '@engclaw/ipc-contract'
import type { ProviderConfig } from './provider'
import { ENGCLAW_MODEL, LlmProviderResolver } from './resolver'

const custom: ProviderConfig = {
  baseUrl: 'https://api.example.com/v1',
  model: 'gpt',
  apiKey: 'sk-1',
  headers: [],
}
const auth = async (): Promise<string | null> => 'token'
const refresh = async (): Promise<string | null> => 'renewed'
const cloud = { baseUrl: 'https://api.engclaw.org/v1/ai', auth, refresh }

function resolver(o: { signedIn: boolean; source: LlmSource; saved: boolean }) {
  return new LlmProviderResolver({
    custom: () => (o.saved ? custom : null),
    source: () => o.source,
    engclaw: () => (o.signedIn ? cloud : null),
  })
}

describe('LlmProviderResolver', () => {
  const cases: {
    signedIn: boolean
    source: LlmSource
    saved: boolean
    active: 'none' | 'custom' | 'engclaw'
  }[] = [
    { signedIn: true, source: 'engclaw', saved: true, active: 'engclaw' },
    { signedIn: true, source: 'engclaw', saved: false, active: 'engclaw' },
    { signedIn: true, source: 'custom', saved: true, active: 'custom' },
    { signedIn: true, source: 'custom', saved: false, active: 'none' },
    { signedIn: false, source: 'engclaw', saved: true, active: 'custom' },
    { signedIn: false, source: 'engclaw', saved: false, active: 'none' },
    { signedIn: false, source: 'custom', saved: true, active: 'custom' },
    { signedIn: false, source: 'custom', saved: false, active: 'none' },
  ]
  it.each(cases)(
    'signed in $signedIn, switch $source, custom saved $saved -> $active',
    ({ active, ...o }) => {
      const r = resolver(o)
      expect(r.active()).toBe(active)
      const config = r.resolve()
      if (active === 'engclaw') {
        expect(config).toMatchObject({ baseUrl: cloud.baseUrl, model: ENGCLAW_MODEL, apiKey: '' })
        expect(config?.auth).toBe(auth)
        expect(config?.refresh).toBe(refresh)
      } else if (active === 'custom') {
        expect(config).toBe(custom)
      } else {
        expect(config).toBeNull()
      }
    },
  )

  it('follows the account and the switch as they change, and never touches the saved provider', () => {
    let signedIn = true
    let source: LlmSource = 'engclaw'
    const r = new LlmProviderResolver({
      custom: () => custom,
      source: () => source,
      engclaw: () => (signedIn ? cloud : null),
    })
    expect(r.active()).toBe('engclaw')
    signedIn = false
    expect(r.active()).toBe('custom')
    expect(r.resolve()).toBe(custom)
    signedIn = true
    source = 'custom'
    expect(r.active()).toBe('custom')
  })
})
