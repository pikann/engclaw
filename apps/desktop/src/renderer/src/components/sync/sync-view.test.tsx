import { renderToStaticMarkup } from 'react-dom/server'
import { createInstance } from 'i18next'
import { I18nextProvider, initReactI18next } from 'react-i18next'
import { beforeAll, describe, expect, it } from 'vitest'
import { i18nOptions, resources } from '@engclaw/i18n'
import type { SyncStatus } from '@engclaw/ipc-contract'
import { SyncFooterStatus } from './sync-footer'
import { ago, lineOf } from './sync-state'
import { SyncView, type SyncViewProps } from './sync-view'

let i18n: ReturnType<typeof createInstance>
beforeAll(async () => {
  i18n = createInstance()
  await i18n.use(initReactI18next).init({ ...i18nOptions, ns: [...i18nOptions.ns], lng: 'en' })
})

const noop = (): void => {}
const idle: SyncStatus = {
  state: 'idle',
  lastSyncedAt: 1_000_000 - 5 * 60_000,
  pending: 0,
  error: null,
  quota: null,
}
const base: SyncViewProps = {
  status: idle,
  usage: null,
  recordings: { count: 3, bytes: 2_500_000 },
  recordingsOn: false,
  enabled: true,
  busy: false,
  now: 1_000_000,
  onSyncNow: noop,
  onRecordings: noop,
  onEnabled: noop,
}
const render = (p: Partial<SyncViewProps> = {}): string =>
  renderToStaticMarkup(
    <I18nextProvider i18n={i18n}>
      <SyncView {...base} {...p} />
    </I18nextProvider>,
  )
const tag = (html: string, id: string): string =>
  new RegExp(`<[a-z]+[^>]*data-testid="${id}"[^>]*>`).exec(html)?.[0] ?? ''

describe('SyncView states', () => {
  it('turned off: says sync is paused and offers only the switch', () => {
    const html = render({ enabled: false })
    expect(html).toContain('data-testid="sync-paused"')
    expect(html).toContain('data-testid="sync-enable"')
    expect(html).not.toContain('data-testid="sync-now"')
  })

  it('off while signed in: says sync is getting ready, with no buttons', () => {
    const html = render({ status: { ...idle, state: 'off', lastSyncedAt: null } })
    expect(html).toContain('data-testid="sync-off"')
    expect(html).toContain('Getting ready to sync')
    expect(html).not.toContain('<button')
  })

  it('up to date: says so with the time, and offers Sync now', () => {
    const html = render()
    expect(html).toContain('Up to date')
    expect(html).toContain('5 minutes ago')
    expect(tag(html, 'sync-now')).not.toMatch(/\sdisabled[\s=>]/)
    expect(html).toContain('data-state="upToDate"')
  })

  it('syncing: says so, and the button waits', () => {
    const html = render({ status: { ...idle, state: 'syncing' } })
    expect(html).toContain('Syncing…')
    expect(tag(html, 'sync-now')).toMatch(/\sdisabled[\s=>]/)
    expect(html).toContain('data-state="syncing"')
  })

  it('offline: the changes are kept, and the time of the last sync is still shown', () => {
    const html = render({ status: { ...idle, state: 'offline', error: 'NETWORK', pending: 4 } })
    expect(html).toContain('Offline. Your changes are kept')
    expect(html).toContain('Waiting to send: 4')
    expect(html).toContain('5 minutes ago')
  })

  it('error: each code has its own plain sentence', () => {
    for (const [error, text] of [
      ['AUTH', 'Sign in again to keep syncing.'],
      ['BUSY', 'Sync is busy right now.'],
      ['FAILED', 'Sync ran into a problem.'],
    ] as const) {
      const html = render({ status: { ...idle, state: 'error', error } })
      expect(html).toContain(text)
      expect(html).toContain('data-state="error"')
    }
  })

  it('over quota: says the storage is full, keeps the changes here, and shows the use', () => {
    const html = render({
      status: {
        ...idle,
        state: 'error',
        error: 'QUOTA',
        pending: 12,
        quota: { limit: 'sync.items', max: 20000 },
      },
      usage: {
        ok: true,
        items: 20000,
        bytes: 5_000_000,
        recordingBytes: 0,
        limits: { items: 20000, bytes: 20_000_000, recordingBytes: 0 },
      },
    })
    expect(html).toContain('sync storage is full')
    expect(html).toContain('Waiting to send: 12')
    expect(html).toContain('Using 20,000 of 20,000 items')
  })

  it('never synced: says so', () => {
    expect(render({ status: { ...idle, lastSyncedAt: null } })).toContain('Not synced yet')
  })

  it('recordings: a labelled switch, off by default, with the size it would use', () => {
    const html = render()
    const sw = tag(html, 'sync-recordings')
    expect(sw).toContain('role="switch"')
    expect(sw).toContain('aria-checked="false"')
    expect(sw).toContain('aria-labelledby="sync-recordings-label"')
    expect(html).toContain('id="sync-recordings-label"')
    expect(html).toContain('2.50 MB of recordings')
    expect(tag(render({ recordingsOn: true }), 'sync-recordings')).toContain('aria-checked="true"')
  })

  it('keeps what is synced in a disclosure, closed by default, with its summary as the label', () => {
    const html = render()
    expect(html).toMatch(/<details[^>]*data-testid="sync-what"/)
    expect(html).not.toMatch(/<details[^>]*\sopen/)
    expect(html).toMatch(/<summary[^>]*>What is synced<\/summary>/)
  })

  it('lists what is synced and what is not, and the privacy note, in plain words', () => {
    const html = render()
    expect(html).toContain('What is synced')
    expect(html).toContain('Flashcards and sets')
    expect(html).toContain('Not synced: speech models')
    expect(html).toContain('not end-to-end encrypted')
  })

  it('every control is a real button or switch that the keyboard reaches', () => {
    const html = render()
    for (const id of ['sync-now']) expect(tag(html, id)).toMatch(/^<button/)
    expect(tag(html, 'sync-recordings')).toMatch(/^<button/)
  })
})

describe('SyncFooterStatus', () => {
  const foot = (state: SyncStatus['state'], error: SyncStatus['error'] = null): string =>
    renderToStaticMarkup(
      <I18nextProvider i18n={i18n}>
        <SyncFooterStatus sync={{ ...idle, state, error }} />
      </I18nextProvider>,
    )

  it('shows nothing while off or unknown', () => {
    expect(foot('off')).toBe('')
    expect(
      renderToStaticMarkup(
        <I18nextProvider i18n={i18n}>
          <SyncFooterStatus sync={null} />
        </I18nextProvider>,
      ),
    ).toBe('')
  })

  it('says each state in a short phrase, with the state for tests', () => {
    expect(foot('idle')).toContain('Synced')
    expect(foot('syncing')).toContain('Syncing…')
    expect(foot('offline', 'NETWORK')).toContain('Sync offline')
    const err = foot('error', 'QUOTA')
    expect(err).toContain('Sync needs attention')
    expect(err).toContain('data-state="error"')
  })
})

describe('sync state helpers', () => {
  it('maps the engine status to one line', () => {
    expect(lineOf({ ...idle, state: 'off' }).kind).toBe('off')
    expect(lineOf({ ...idle, state: 'error', error: 'QUOTA' })).toEqual({
      kind: 'error',
      code: 'QUOTA',
    })
    expect(lineOf(idle)).toEqual({ kind: 'upToDate', lastSyncedAt: idle.lastSyncedAt })
  })

  it('words the time in the language of the app', () => {
    expect(ago(0, 3 * 3600_000, 'en')).toBe('3 hours ago')
    expect(ago(0, 30_000, 'en')).toBe('now')
    expect(ago(0, 3 * 3600_000, 'vi')).not.toBe('3 hours ago')
  })
})

void resources
