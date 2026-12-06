import { useNavigate, useLocation } from 'react-router'
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { DEFAULT_LOCALE, localeName, pickerLocales, resolveLocale } from '@engclaw/i18n'
import { LanguagePickerButton } from '@/components/language-picker'
import type { LearningLanguage, PronunciationGuideLanguage } from '@engclaw/ipc-contract'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Label } from '@/components/ui/label'

const Context = createContext<{ language: LearningLanguage }>({ language: 'en' })
export const useLearningLanguage = () => useContext(Context).language

const ForeignContext = createContext(false)
/** True while showing words of another language, or in the look-only quick window: no practice. */
export const useForeignWords = () => useContext(ForeignContext)

const CardsContext = createContext(true)
/** False for words of another language; flashcards stay available in the look-only quick window. */
export const useCanAddCards = () => useContext(CardsContext)

/** Makes the dictionary below follow the language of a word instead of the learning language. */
export function LookupLanguage({
  language,
  lookOnly,
  children,
}: {
  language: LearningLanguage
  /** No practice even in the learned language (the quick window); flashcards can still be added. */
  lookOnly?: boolean
  children: ReactNode
}) {
  const own = useLearningLanguage()
  const otherLanguage = useContext(ForeignContext) || language !== own
  const foreign = otherLanguage || !!lookOnly
  return (
    <ForeignContext.Provider value={foreign}>
      <CardsContext.Provider value={!otherLanguage}>
        <Context.Provider value={{ language }}>{children}</Context.Provider>
      </CardsContext.Provider>
    </ForeignContext.Provider>
  )
}

const GuideContext = createContext<{
  preference: PronunciationGuideLanguage
  change: (value: PronunciationGuideLanguage) => void
  saving: boolean
  error: boolean
}>({ preference: 'auto', change: () => undefined, saving: false, error: false })

export function usePronunciationGuide() {
  const { preference } = useContext(GuideContext)
  const { i18n } = useTranslation()
  const chosen = preference === 'auto' ? resolveLocale(i18n.language) : preference
  // A locale without translated guidance shows English text, labelled as English.
  const language = i18n.exists('englishGuide.title', { lng: chosen, fallbackLng: [] })
    ? chosen
    : DEFAULT_LOCALE
  return { language, t: i18n.getFixedT(language, 'common') }
}

export function PronunciationGuideLanguageSelect({ id }: { id: string }) {
  const { t } = useTranslation()
  const { preference, change, saving, error } = useContext(GuideContext)
  const auto = t('pronunciation.followInterface')
  return (
    <div>
      <LanguagePickerButton
        labelledBy={id}
        testId="pronunciation-guide-language"
        value={preference}
        label={preference === 'auto' ? auto : localeName(preference)}
        disabled={saving}
        locales={pickerLocales()}
        extras={[{ value: 'auto', label: auto }]}
        title={t('pronunciation.settingsLabel')}
        onSelect={(value) => change(value as PronunciationGuideLanguage)}
      />
      {error && <p role="alert">{t('pronunciation.saveError')}</p>}
    </div>
  )
}

const ChangeContext = createContext<{
  change: (language: LearningLanguage) => void
  saving: boolean
  error: boolean
}>({ change: () => undefined, saving: false, error: false })

export function LearningLanguageProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [preference, setPreference] = useState<PronunciationGuideLanguage>('auto')
  const [savingGuide, setSavingGuide] = useState(false)
  const [guideError, setGuideError] = useState(false)
  const [language, setLanguage] = useState<LearningLanguage>('en')
  const [ready, setReady] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(false)
  useEffect(() => {
    let live = true
    void window.engclaw.app
      .getSettings()
      .then((settings) => {
        if (live) {
          setLanguage(settings.learningLanguage)
          setPreference(settings.pronunciationGuideLanguage)
          setReady(true)
        }
      })
      .catch(() => {
        if (live) {
          setError(true)
          setReady(true)
        }
      })
    return () => {
      live = false
    }
  }, [])
  const change = async (next: LearningLanguage) => {
    if (saving || next === language) return
    setSaving(true)
    setError(false)
    try {
      const saved = await window.engclaw.app.updateSettings({ learningLanguage: next })
      window.speechSynthesis?.cancel()
      setLanguage(saved.learningLanguage)
      navigate(pathname, { replace: true, state: null })
    } catch {
      setError(true)
    } finally {
      setSaving(false)
    }
  }
  const changeGuide = async (value: PronunciationGuideLanguage) => {
    if (savingGuide || value === preference) return
    setSavingGuide(true)
    setGuideError(false)
    try {
      const saved = await window.engclaw.app.updateSettings({ pronunciationGuideLanguage: value })
      setPreference(saved.pronunciationGuideLanguage)
    } catch {
      setGuideError(true)
    } finally {
      setSavingGuide(false)
    }
  }

  if (!ready) return null
  return (
    <ChangeContext.Provider value={{ change: (next) => void change(next), saving, error }}>
      <Context.Provider value={{ language }}>
        <GuideContext.Provider
          value={{
            preference,
            change: (value) => void changeGuide(value),
            saving: savingGuide,
            error: guideError,
          }}
        >
          {children}
        </GuideContext.Provider>
      </Context.Provider>
    </ChangeContext.Provider>
  )
}

/** Changes the language to learn, with the state of the save. */
export const useChangeLearningLanguage = () => useContext(ChangeContext)

export function LearningLanguageSelect() {
  const { t } = useTranslation()
  const language = useLearningLanguage()
  const { change, saving, error } = useChangeLearningLanguage()
  return (
    <div className="flex items-center gap-2 text-sm">
      <Label htmlFor="learning-language" className="text-muted-foreground">
        {t('learning.label')}
      </Label>
      <Select
        value={language}
        disabled={saving}
        onValueChange={(value) => change(value as LearningLanguage)}
      >
        <SelectTrigger
          id="learning-language"
          data-testid="learning-language"
          size="sm"
          title={t('learning.switchHint')}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="en">{t('learning.en')}</SelectItem>
          <SelectItem value="zh">{t('learning.zh')}</SelectItem>
        </SelectContent>
      </Select>
      {error && <span role="alert">{t('learning.saveError')}</span>}
    </div>
  )
}
