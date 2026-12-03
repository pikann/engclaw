import { renderToStaticMarkup } from 'react-dom/server'
import { createInstance } from 'i18next'
import { I18nextProvider, initReactI18next } from 'react-i18next'
import { beforeAll, describe, expect, it } from 'vitest'
import { i18nOptions, pickerLocales } from '@engclaw/i18n'
import { LanguagesStepView } from './languages-step-view'

let i18n: ReturnType<typeof createInstance>
beforeAll(async () => {
  i18n = createInstance()
  await i18n.use(initReactI18next).init({ ...i18nOptions, ns: [...i18nOptions.ns], lng: 'en' })
})

const render = (props: Partial<Parameters<typeof LanguagesStepView>[0]> = {}) =>
  renderToStaticMarkup(
    <I18nextProvider i18n={i18n}>
      <LanguagesStepView
        steps={['languages', 'models']}
        locales={pickerLocales()}
        appLanguage="vi"
        learning="en"
        query=""
        onQuery={() => {}}
        onAppLanguage={() => {}}
        onLearning={() => {}}
        actions={null}
        {...props}
      />
    </I18nextProvider>,
  )

const option = (html: string, tag: string): string =>
  new RegExp(`<button[^>]*data-testid="onboarding-language-${tag}"[^>]*>`).exec(html)?.[0] ?? ''

describe('LanguagesStepView', () => {
  it('lists every picker language under its own name, with the app language selected', () => {
    const html = render()
    for (const tag of pickerLocales()) expect(option(html, tag), tag).not.toBe('')
    expect(html).toContain('Tiếng Việt')
    expect(option(html, 'vi')).toContain('data-state="on"')
    expect(option(html, 'en')).toContain('data-state="off"')
  })

  it('searches by the language’s own or English name', () => {
    const own = render({ query: 'Deutsch' })
    expect(option(own, 'de')).not.toBe('')
    expect(option(own, 'vi')).toBe('')
    expect(option(render({ query: 'german' }), 'de')).not.toBe('')
  })

  it('says so when no language matches', () => {
    const html = render({ query: 'qwerty' })
    expect(html).toContain('No language matches your search.')
    expect(html).not.toContain('data-testid="onboarding-language-')
  })

  it('offers English and Mandarin to learn and says what is English only', () => {
    const html = render({ learning: 'zh' })
    expect(option(html, 'en')).not.toBe('')
    const learn = (code: string) =>
      new RegExp(`<button[^>]*data-testid="onboarding-learn-${code}"[^>]*>`).exec(html)?.[0] ?? ''
    expect(learn('zh')).toContain('data-state="on"')
    expect(learn('en')).toContain('data-state="off"')
    expect(html).toContain('The game and IPA learning are English only for now.')
    expect(html).toContain(
      'Pronunciation guidance and translations use your app language where available.',
    )
  })

  it('reports a choice that could not be saved', () => {
    expect(render({ error: true })).toContain('role="alert"')
    expect(render()).not.toContain('role="alert"')
  })
})
