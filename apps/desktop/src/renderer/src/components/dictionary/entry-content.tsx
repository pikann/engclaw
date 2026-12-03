import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { localeDir } from '@engclaw/i18n'
import { STYLE_RESOURCE } from '@engclaw/dictionary'
import type { DictionaryEntry } from '@engclaw/ipc-contract'

/**
 * The app's own look for an article. Theme colours are custom properties, which reach into the
 * shadow root; the dictionary's own sheet comes after and stays inside it.
 */
const BASE_STYLE = `
  :host { display: block; font-size: 0.875rem; line-height: 1.5; overflow-wrap: anywhere; }
  a[data-word], a[data-sound] {
    color: var(--primary); text-decoration: underline; text-underline-offset: 3px; cursor: pointer;
  }
  img { max-width: 100%; height: auto; }
  table { border-collapse: collapse; }
  td, th { padding: 0.125rem 0.5rem; text-align: start; vertical-align: top; }
  p, ol, ul, dl { margin-block: 0.375rem; }
  h1, h2, h3, h4, h5, h6 { font-size: 1em; margin-block: 0.5rem 0.25rem; }
  :host-context(.dark) font[color] { filter: brightness(1.9) saturate(0.8); }
`

async function fileOf(dictionary: string, name: string) {
  return window.engclaw.dictionary.resource({ id: dictionary, name }).catch(() => null)
}

const dataUrl = (mime: string, data: Uint8Array): string => {
  let binary = ''
  for (let i = 0; i < data.length; i += 0x8000)
    binary += String.fromCharCode(...data.subarray(i, i + 0x8000))
  return `data:${mime};base64,${btoa(binary)}`
}

/**
 * An imported article. Its HTML was rebuilt from an allowed subset at import; it is shown in a
 * shadow root so that its styles cannot touch the app, and the app's policy forbids scripts and
 * anything from the network.
 */
function Article({
  dictionary,
  body,
  onWord,
}: {
  dictionary: string
  body: string
  onWord: (word: string) => void
}) {
  const { t } = useTranslation()
  const host = useRef<HTMLDivElement>(null)
  const follow = useRef(onWord)
  follow.current = onWord
  const soundLabel = t('result.hearIt')

  useEffect(() => {
    const element = host.current!
    const root = element.shadowRoot ?? element.attachShadow({ mode: 'open' })
    let live = true
    let playing: HTMLAudioElement | undefined
    const style = document.createElement('style')
    style.textContent = BASE_STYLE
    const own = document.createElement('style')
    const article = document.createElement('div')
    article.innerHTML = body
    root.replaceChildren(style, own, article)

    void fileOf(dictionary, STYLE_RESOURCE).then((file) => {
      if (live && file) own.textContent = new TextDecoder().decode(file.data)
    })
    // A picture the dictionary gives no description for is treated as decoration.
    for (const image of article.querySelectorAll('img:not([alt])')) image.setAttribute('alt', '')
    for (const image of article.querySelectorAll<HTMLImageElement>('img[data-res]')) {
      void fileOf(dictionary, image.dataset['res']!).then((file) => {
        if (live && file) image.src = dataUrl(file.mime, file.data)
      })
    }
    for (const link of article.querySelectorAll<HTMLElement>('a[data-word], a[data-sound]')) {
      link.tabIndex = 0
      link.setAttribute('role', 'button')
      if (link.dataset['sound'] && !link.textContent?.trim()) {
        link.append('🔊')
        link.setAttribute('aria-label', soundLabel)
      }
    }
    const activate = (event: Event) => {
      const link = (event.target as Element).closest<HTMLElement>('a[data-word], a[data-sound]')
      if (!link) return
      event.preventDefault()
      const { word, sound } = link.dataset
      if (word) return follow.current(word)
      void fileOf(dictionary, sound!).then((file) => {
        if (!live || !file) return
        playing?.pause()
        const url = URL.createObjectURL(
          new Blob([file.data as Uint8Array<ArrayBuffer>], { type: file.mime }),
        )
        playing = new Audio(url)
        playing.onended = () => URL.revokeObjectURL(url)
        void playing.play().catch(() => URL.revokeObjectURL(url))
      })
    }
    const key = (event: Event) => {
      const pressed = (event as KeyboardEvent).key
      if (pressed === 'Enter' || pressed === ' ') activate(event)
    }
    article.addEventListener('click', activate)
    article.addEventListener('keydown', key)
    return () => {
      live = false
      playing?.pause()
    }
  }, [dictionary, body, soundLabel])

  // The wrapper keeps whatever the dictionary's styles do inside its own box.
  return (
    <div style={{ contain: 'content' }}>
      <div ref={host} data-testid="dictionary-article" />
    </div>
  )
}

/** One entry of a dictionary, in the entry's own language and direction. */
export function EntryContent({
  dictionary,
  entry,
  headwordLanguage,
  language,
  onWord,
}: {
  dictionary: string
  entry: DictionaryEntry
  headwordLanguage: 'en' | 'zh'
  /** The language the dictionary is written in. */
  language: string
  onWord: (word: string) => void
}) {
  const { t } = useTranslation()
  const { content } = entry
  const direction = localeDir(language)
  return (
    <section className="space-y-2" data-testid="dictionary-entry">
      <h3 className="text-base font-semibold break-words">
        <span lang={headwordLanguage === 'zh' ? 'zh-CN' : 'en'} dir="auto">
          {entry.word}
        </span>
        {entry.readings.length > 0 && (
          <span className="text-muted-foreground ms-2 text-sm font-normal" dir="auto">
            {entry.readings.join(' · ')}
          </span>
        )}
      </h3>
      <div lang={language} dir={direction}>
        {content.format === 'senses' ? (
          <ol className="list-decimal space-y-1.5 ps-5 text-sm">
            {content.senses.map((sense, i) => (
              <li key={i}>
                {sense.pos && (
                  <span className="text-muted-foreground me-1 text-xs">
                    {t(`dict.pos.${sense.pos}`, { defaultValue: sense.pos })}
                  </span>
                )}
                <span dir="auto">{sense.definition}</span>
                {sense.example && (
                  <span className="text-muted-foreground block italic" dir="auto">
                    “{sense.example}”
                  </span>
                )}
              </li>
            ))}
          </ol>
        ) : content.format === 'text' ? (
          <p className="text-sm break-words whitespace-pre-wrap">{content.body}</p>
        ) : (
          <Article dictionary={dictionary} body={content.body} onWord={onWord} />
        )}
      </div>
    </section>
  )
}

/** The dictionaries that have something for a word; null while asking. */
export function useDictionaryLookup(word: string | null, language: 'en' | 'zh') {
  const [found, setFound] = useState<{
    key: string
    value: Awaited<ReturnType<typeof window.engclaw.dictionary.lookup>> | null
  } | null>(null)
  const key = word === null ? null : `${language}:${word}`
  useEffect(() => {
    if (word === null) return
    let live = true
    const mine = `${language}:${word}`
    window.engclaw.dictionary.lookup({ word, language }).then(
      (value) => live && setFound({ key: mine, value }),
      () => live && setFound({ key: mine, value: null }),
    )
    return () => {
      live = false
    }
  }, [word, language])
  return key !== null && found?.key === key ? found : null
}
