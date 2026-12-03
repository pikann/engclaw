import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Languages } from 'lucide-react'
import { isLocale, localeName, pickerLocales } from '@engclaw/i18n'
import { LanguagePicker } from '@/components/language-picker'
import { Button } from '@/components/ui/button'

/** The searchable interface language picker, which applies the choice at once. */
function InterfaceLanguagePicker({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t, i18n } = useTranslation()
  return (
    <LanguagePicker
      open={open}
      onOpenChange={onOpenChange}
      locales={pickerLocales()}
      value={i18n.resolvedLanguage ?? i18n.language}
      title={t('language.label')}
      onSelect={(language) => {
        if (isLocale(language)) void window.engclaw.settings.setLanguage({ language })
      }}
    />
  )
}

/** The picker the app menu opens. Mounted at the root, so it works from every screen. */
export function MenuLanguagePicker() {
  const [open, setOpen] = useState(false)
  useEffect(() => window.engclaw.settings.onOpenLanguagePicker(() => setOpen(true)), [])
  return <InterfaceLanguagePicker open={open} onOpenChange={setOpen} />
}

/** The interface language button. */
export function LanguageSwitcher() {
  const { t, i18n } = useTranslation()
  const [open, setOpen] = useState(false)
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
      <InterfaceLanguagePicker open={open} onOpenChange={setOpen} />
    </>
  )
}
