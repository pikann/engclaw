import i18next from 'i18next'
import { afterAll, describe, expect, it } from 'vitest'
import { formatBytes } from './format'

describe('formatBytes without an explicit locale', () => {
  afterAll(() => i18next.changeLanguage('en'))

  it('follows the interface language, not the system locale', async () => {
    await i18next.init({ lng: 'de', resources: {} })
    expect(formatBytes(1_260_000_000)).toBe('1,26 GB')
    await i18next.changeLanguage('en')
    expect(formatBytes(1_260_000_000)).toBe('1.26 GB')
  })

  it('still takes an explicit locale', () => {
    expect(formatBytes(1_260_000_000, 'de')).toBe('1,26 GB')
  })
})
