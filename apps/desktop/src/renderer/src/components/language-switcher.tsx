import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Languages } from 'lucide-react'
import { isLocale, localeName, pickerLocales } from '@engclaw/i18n'
import { LanguagePicker } from '@/components/language-picker'
import { Button } from '@/components/ui/button'

/** The interface language button. It also opens when the app menu asks for the picker. */
export function LanguageSwitcher() {
  const { t, i18n } = useTranslation()
  const [open, setOpen] = useState(false)
  useEffect(() => window.engclaw.settings.onOpenLanguagePicker(() => setOpen(true)), [])
  const current = i18n.resolvedLanguage ?? i18n.language
  return (
    <>
      <Button
        variant="outline"
        size="sm"
        data-testid="language-switcher"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <Languages /> {t('language.label')}
        <span className="text-muted-foreground font-normal">{localeName(current)}</span>
      </Button>
      <LanguagePicker
        open={open}
        onOpenChange={setOpen}
        locales={pickerLocales()}
        value={current}
        title={t('language.label')}
        onSelect={(language) => {
          if (isLocale(language)) void window.engclaw.settings.setLanguage({ language })
        }}
      />
    </>
  )
}
