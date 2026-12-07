import { LOCALE_META, localeName, PSEUDO_LOCALE, SUPPORTED_LOCALES } from '@engclaw/i18n'
import {
  ANALYZE_MAX_CHARS,
  TRANSLATE_CONTEXT_MAX_CHARS,
  TRANSLATE_MAX_CHARS,
  type LearningLanguage,
  type TextAnalysisErrorCode,
  type TextAnalysisRequest,
  type TextAnalysisResult,
  type TextAnalysisSuccess,
  type TranslateErrorCode,
  type TranslateRequest,
  type TranslateResult,
  type TranslationHistoryItem,
  type TranslationShown,
} from '@engclaw/ipc-contract'
import { normalizeWord, segmentText } from './words'

/** The languages offered in the pickers: independent of the interface and learning languages. */
export const translateLanguages = (): string[] =>
  SUPPORTED_LOCALES.filter((l) => l !== PSEUDO_LOCALE)

/** A language's own name; a detected language outside the list is named in the interface language. */
export function languageLabel(tag: string, uiLanguage: string): string {
  if (LOCALE_META[tag]) return localeName(tag)
  return new Intl.DisplayNames([uiLanguage, 'en'], { type: 'language' }).of(tag) ?? tag
}

/** The dictionary that can explain words of this language; only English and Chinese are clickable. */
export function dictionaryLanguage(tag: string | null): LearningLanguage | null {
  const language = tag?.split('-')[0]
  return language === 'en' || language === 'zh' ? language : null
}

const RTL_LANGUAGES = ['ar', 'dv', 'fa', 'he', 'ps', 'sd', 'ug', 'ur', 'yi']
const RTL_FIRST = /^\P{L}*[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Thaana}]/u

/**
 * Which way a block of text reads. `dir="auto"` cannot decide this here: it skips the isolated
 * runs that the words are rendered in.
 */
export function textDirection(language: string | null, text: string): 'ltr' | 'rtl' {
  if (language) return RTL_LANGUAGES.includes(language.split('-')[0]!) ? 'rtl' : 'ltr'
  return RTL_FIRST.test(text) ? 'rtl' : 'ltr'
}

/** The word or short phrase selected in the source text, ready to look up; null for anything else. */
export function selectedWord(
  text: string,
  start: number,
  end: number,
): { word: string; at: number } | null {
  const picked = text.slice(start, end)
  const parts = segmentText(picked)
  const words = parts.filter((p) => p.word !== null)
  if (words.length === 0 || picked.trim().length > 40 || picked.includes('\n')) return null
  const first = parts.findIndex((p) => p.word !== null)
  let last = parts.length - 1
  while (parts[last]!.word === null) last--
  const phrase = parts
    .slice(first, last + 1)
    .map((p) => p.text)
    .join('')
  if (phrase.split(/\s+/u).length > 3) return null
  const at = start + parts.slice(0, first).reduce((n, p) => n + p.text.length, 0)
  return { word: normalizeWord(phrase), at }
}

export type Success = Extract<TranslateResult, { ok: true }>

export interface Ran {
  text: string
  context: string
  source: string
  target: string
}

/** What produced the analysis on screen. */
export interface AnalysisRan {
  text: string
  context: string
  /** As asked: `auto` or a chosen language. */
  language: string
}

export interface AnalysisState {
  phase: 'idle' | 'running' | 'done' | 'error'
  ran: AnalysisRan | null
  result: TextAnalysisSuccess | null
  error: TextAnalysisErrorCode | null
  /** What the provider said about the failure, when it said anything. */
  detail?: string
}

export type TranslateMode = 'translate' | 'analyze'

export interface TranslateState {
  /** Which result is on screen; the other one is kept to switch back to. */
  mode: TranslateMode
  text: string
  context: string
  /** `auto` until the user picks a language. */
  source: string
  target: string
  phase: 'idle' | 'running' | 'done' | 'error'
  /** What produced the result on screen. */
  ran: Ran | null
  result: Success | null
  error: TranslateErrorCode | null
  /** What the provider said about the failure, when it said anything. */
  errorDetail?: string
  /** Text that was typed but not translated when a saved result took its place. */
  draft: Pick<TranslateState, 'text' | 'context' | 'source' | 'target'> | null
  analysis: AnalysisState
}

interface Api {
  run(request: TranslateRequest): Promise<TranslateResult>
  cancel(requestId: string): Promise<unknown>
  analyze(request: TextAnalysisRequest): Promise<TextAnalysisResult>
  cancelAnalyze(requestId: string): Promise<unknown>
}

const PAIR_KEY = 'engclaw.translate.pair'
type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>

function loadPair(storage: Storage, fallbackTarget: string): { source: string; target: string } {
  const fallback = { source: 'auto', target: fallbackTarget }
  try {
    const saved = JSON.parse(storage.getItem(PAIR_KEY) ?? 'null') as Partial<typeof fallback> | null
    return typeof saved?.source === 'string' && typeof saved.target === 'string'
      ? { source: saved.source, target: saved.target }
      : fallback
  } catch {
    return fallback
  }
}

export const runnable = ({ text }: { text: string }): boolean =>
  text.trim().length > 0 && text.trim().length <= TRANSLATE_MAX_CHARS

/** Analyses take shorter texts than translations (ENGC-266). */
export const analyzable = ({ text }: { text: string }): boolean =>
  text.trim().length > 0 && text.trim().length <= ANALYZE_MAX_CHARS

const NO_ANALYSIS: AnalysisState = { phase: 'idle', ran: null, result: null, error: null }

/**
 * What the Translate screen and the quick window are doing. Kept outside React so that typed text
 * and a running request survive a visit to another page.
 */
export function createTranslateSession(
  api: Api,
  storage: Storage,
  appLanguage: string,
  /** The language analyses are explained in; read when one is run. */
  explainIn: () => string = () => appLanguage,
) {
  let state: TranslateState = {
    mode: 'translate',
    analysis: NO_ANALYSIS,
    text: '',
    context: '',
    ...loadPair(storage, appLanguage),
    phase: 'idle',
    ran: null,
    result: null,
    error: null,
    draft: null,
  }
  let current: string | null = null
  const listeners = new Set<() => void>()
  const set = (patch: Partial<TranslateState>): void => {
    state = { ...state, ...patch }
    listeners.forEach((l) => l())
  }
  const savePair = (): void =>
    storage.setItem(PAIR_KEY, JSON.stringify({ source: state.source, target: state.target }))

  const stop = (): void => {
    if (current) void api.cancel(current)
    current = null
  }
  let analysing: string | null = null
  const setAnalysis = (patch: Partial<AnalysisState>): void =>
    set({ analysis: { ...state.analysis, ...patch } })
  const stopAnalysis = (): void => {
    if (analysing) void api.cancelAnalyze(analysing)
    analysing = null
  }

  const analyze = async (): Promise<void> => {
    if (!analyzable(state) || state.analysis.phase === 'running') return
    const ran: AnalysisRan = {
      text: state.text.trim(),
      context: state.context.trim().slice(0, TRANSLATE_CONTEXT_MAX_CHARS),
      language: state.source,
    }
    const requestId = crypto.randomUUID()
    analysing = requestId
    set({
      mode: 'analyze',
      draft: null,
      analysis: { phase: 'running', ran, result: null, error: null },
    })
    const reply = await api
      .analyze({
        requestId,
        text: ran.text,
        ...(ran.context ? { context: ran.context } : {}),
        language: ran.language,
        appLanguage: explainIn(),
      })
      .catch((): TextAnalysisResult => ({ ok: false, code: 'FAILED' }))
    if (analysing !== requestId) return
    analysing = null
    if (reply.ok) setAnalysis({ phase: 'done', result: reply })
    else if (reply.code === 'CANCELLED') setAnalysis({ phase: 'idle' })
    else setAnalysis({ phase: 'error', error: reply.code, detail: reply.detail })
  }

  const submit = async (): Promise<void> => {
    if (!runnable(state) || state.phase === 'running') return
    const ran: Ran = {
      text: state.text.trim(),
      context: state.context.trim().slice(0, TRANSLATE_CONTEXT_MAX_CHARS),
      source: state.source,
      target: state.target,
    }
    const requestId = crypto.randomUUID()
    current = requestId
    set({
      mode: 'translate',
      phase: 'running',
      error: null,
      errorDetail: undefined,
      result: null,
      ran,
      draft: null,
    })
    const reply = await api
      .run({ requestId, ...ran })
      .catch((): TranslateResult => ({ ok: false, code: 'FAILED' }))
    if (current !== requestId) return
    current = null
    if (reply.ok) set({ phase: 'done', result: reply })
    else if (reply.code === 'CANCELLED') set({ phase: 'idle' })
    else set({ phase: 'error', error: reply.code, errorDetail: reply.detail })
  }

  /**
   * A request for a pair that is no longer chosen is dropped, so its reply can neither appear under
   * the new languages nor be saved. True when there was one.
   */
  const dropRunning = (): boolean => {
    if (state.phase !== 'running') return false
    stop()
    set({ phase: 'idle' })
    return true
  }

  /** The language the source is known to be in, chosen or detected. */
  const knownSource = (): string | null =>
    state.source !== 'auto' ? state.source : (state.result?.sourceLanguage ?? null)

  return {
    get: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    setText: (text: string) => set({ text }),
    setContext: (context: string) => set({ context }),
    /** Overriding the language of a result, or of a run under way, runs it again. */
    async setSource(source: string) {
      if (source === state.source) return
      const shown = state.phase === 'done' && state.text.trim() === state.ran?.text
      const rerun = dropRunning() || shown
      set({ source })
      savePair()
      if (rerun) await submit()
    },
    setTarget(target: string) {
      if (target === state.target) return
      dropRunning()
      set({ target })
      savePair()
    },
    canSwap: () => knownSource() !== null,
    swap() {
      const source = knownSource()
      if (!source) return
      dropRunning()
      set({ source: state.target, target: source })
      savePair()
    },
    submit,
    analyze,
    setMode: (mode: TranslateMode) => set({ mode }),
    cancelAnalysis() {
      stopAnalysis()
      setAnalysis({ phase: 'idle' })
    },
    restoreDraft() {
      if (!state.draft) return
      stop()
      stopAnalysis()
      set({
        ...state.draft,
        draft: null,
        phase: 'idle',
        ran: null,
        result: null,
        error: null,
        analysis: NO_ANALYSIS,
      })
    },
    cancel() {
      stop()
      set({ phase: 'idle' })
    },
    /** A saved result is shown as it was; nothing is sent. */
    /** The result on screen, to hand to another window; null when there is none. */
    shown(): TranslationShown | null {
      if (state.mode === 'analyze') {
        const { phase, ran, result } = state.analysis
        if (phase !== 'done' || !ran || !result) return null
        return {
          kind: 'analysis',
          text: ran.text,
          context: ran.context,
          source: ran.language,
          target: explainIn(),
          result,
        }
      }
      if (state.phase !== 'done' || !state.ran || !state.result) return null
      return { kind: 'translation', ...state.ran, result: state.result }
    },
    show(item: TranslationShown | TranslationHistoryItem) {
      stop()
      stopAnalysis()
      const { text, context, source } = item
      // Text without a result of its own exists nowhere else, so it is kept to come back to.
      const typed = state.text.trim()
      const translated =
        (state.phase === 'done' && typed === state.ran?.text) ||
        (state.analysis.phase === 'done' && typed === state.analysis.ran?.text)
      const draft =
        state.text.trim() && !translated
          ? {
              text: state.text,
              context: state.context,
              source: state.source,
              target: state.target,
            }
          : state.draft
      if (item.kind === 'analysis') {
        set({
          mode: 'analyze',
          draft,
          text,
          context,
          source,
          analysis: {
            phase: 'done',
            ran: { text, context, language: source },
            result: item.result,
            error: null,
          },
        })
        return
      }
      const { target, result } = item
      set({
        mode: 'translate',
        draft,
        text,
        context,
        source,
        target,
        phase: 'done',
        ran: { text, context, source, target },
        result,
        error: null,
      })
    },
  }
}

export type TranslateSession = ReturnType<typeof createTranslateSession>

/** Card text the deck accepts; longer translations are sentences, not flashcards. */
const CARD_MAX = 120

/** What a flashcard made from a translation holds, before it is a `CardDraft`. */
export interface TranslationCard {
  text: string
  meaning: string
  example: string | null
}

/**
 * A flashcard from a translation, with its learning-language side as the card and the other as
 * the meaning. Null when neither side is in the learning language or the text is too long for a
 * card. `pair` is the other side: a translation option or a word meaning.
 */
export function translationCard(
  ran: Pick<Ran, 'text' | 'source' | 'target'>,
  sourceLanguage: string | null,
  learning: LearningLanguage,
  pair: { text: string; example?: string },
): TranslationCard | null {
  const fits = (s: string) => s.trim().length > 0 && s.trim().length <= CARD_MAX
  const example = pair.example?.trim() || null
  if (dictionaryLanguage(sourceLanguage ?? ran.source) === learning && fits(ran.text))
    return { text: ran.text.trim(), meaning: pair.text, example }
  if (dictionaryLanguage(ran.target) === learning && fits(pair.text))
    return { text: pair.text.trim(), meaning: ran.text.trim(), example: null }
  return null
}
