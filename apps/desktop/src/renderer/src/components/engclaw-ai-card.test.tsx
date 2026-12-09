import { renderToStaticMarkup } from 'react-dom/server'
import { createInstance } from 'i18next'
import { I18nextProvider, initReactI18next } from 'react-i18next'
import { beforeAll, describe, expect, it } from 'vitest'
import { i18nOptions } from '@engclaw/i18n'
import { EngclawAiCardView } from './engclaw-ai-card'

let i18n: ReturnType<typeof createInstance>
beforeAll(async () => {
  i18n = createInstance()
  await i18n.use(initReactI18next).init({ ...i18nOptions, ns: [...i18nOptions.ns], lng: 'en' })
})

const noop = (): void => {}
const render = (p: Partial<Parameters<typeof EngclawAiCardView>[0]> = {}): string =>
  renderToStaticMarkup(
    <I18nextProvider i18n={i18n}>
      <EngclawAiCardView
        signedIn={false}
        on={false}
        email={null}
        onToggle={noop}
        onSignIn={noop}
        form={null}
        {...p}
      />
    </I18nextProvider>,
  )

const switchTag = (html: string): string =>
  /<button[^>]*data-testid="llm-engclaw-switch"[^>]*>/.exec(html)?.[0] ?? ''

describe('EngclawAiCardView', () => {
  it('signed out: says what signing in gives and offers Sign in, with no switch', () => {
    const html = render()
    expect(html).toContain('Sign in to use Engclaw AI')
    expect(html).toContain('data-testid="llm-engclaw-signin"')
    expect(html).not.toContain('llm-engclaw-switch')
  })

  it('signed out with the form open: shows the form instead of the button', () => {
    const html = render({ form: <p data-testid="inner-form">form</p> })
    expect(html).toContain('data-testid="inner-form"')
    expect(html).not.toContain('llm-engclaw-signin')
  })

  it('signed in, switch on: Engclaw AI is in use and your own provider is kept', () => {
    const html = render({ signedIn: true, on: true, email: 'a@b.co' })
    expect(switchTag(html)).toContain('aria-checked="true"')
    expect(switchTag(html)).toContain('role="switch"')
    expect(html).toContain('Use Engclaw AI')
    expect(html).toContain('Your own provider is kept.')
    expect(html).toContain('Signed in as a@b.co')
    expect(html).not.toContain('llm-engclaw-signin')
  })

  it('signed in, switch off: says the own provider is in use until it is turned on', () => {
    const html = render({ signedIn: true, on: false })
    expect(switchTag(html)).toContain('aria-checked="false"')
    expect(html).toContain('your own provider is used')
  })

  it('names the switch for screen readers by its title', () => {
    const html = render({ signedIn: true, on: true })
    const labelled = /aria-labelledby="([^"]+)"/.exec(switchTag(html))?.[1]
    expect(labelled).toBeTruthy()
    expect(html).toMatch(new RegExp(`<h3 id="${labelled}"[^>]*>Use Engclaw AI</h3>`))
  })
})
