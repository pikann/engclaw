import { useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check } from 'lucide-react'
import { localeDir, localeEnglishName, localeName, searchLocales, type Locale } from '@engclaw/i18n'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

export interface PickerExtra {
  value: string
  label: string
}

/**
 * A searchable list of languages. Finds a language by its own name, its English name or its tag.
 * Keyboard: type to filter, Up/Down to move, Enter to choose, Escape to close.
 */
export function LanguagePicker({
  open,
  onOpenChange,
  locales,
  value,
  onSelect,
  title,
  extras = [],
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  locales: readonly Locale[]
  value: string
  onSelect: (value: string) => void
  title: string
  /** Fixed entries shown above the languages when nothing is typed (for example "Follow interface"). */
  extras?: PickerExtra[]
}) {
  const { t } = useTranslation()
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const listId = useId()
  const listRef = useRef<HTMLUListElement>(null)

  const shown = useMemo(() => {
    const found = searchLocales(query, locales)
    return query.trim() === ''
      ? [
          ...extras.map((e) => ({ ...e, locale: null as Locale | null })),
          ...found.map((l) => ({ value: l, label: localeName(l), locale: l as Locale | null })),
        ]
      : found.map((l) => ({ value: l, label: localeName(l), locale: l as Locale | null }))
  }, [query, locales, extras])
  const current = Math.min(active, Math.max(shown.length - 1, 0))
  const optionId = (i: number) => `${listId}-${i}`

  const choose = (v: string) => {
    onSelect(v)
    onOpenChange(false)
  }
  const move = (to: number) => {
    const next = (to + shown.length) % Math.max(shown.length, 1)
    setActive(next)
    listRef.current?.children[next]?.scrollIntoView({ block: 'nearest' })
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) {
          setQuery('')
          setActive(0)
        }
        onOpenChange(o)
      }}
    >
      <DialogContent className="max-w-sm gap-3 p-4" data-testid="language-picker">
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription className="sr-only">{t('language.pickerHint')}</DialogDescription>
        <Input
          autoFocus
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={shown.length > 0 ? optionId(current) : undefined}
          aria-label={t('language.search')}
          placeholder={t('language.search')}
          value={query}
          data-testid="language-search"
          onChange={(e) => {
            setQuery(e.target.value)
            setActive(0)
          }}
          onKeyDown={(e) => {
            const target = shown[current]
            const to =
              e.key === 'ArrowDown'
                ? current + 1
                : e.key === 'ArrowUp'
                  ? current - 1
                  : e.key === 'Home'
                    ? 0
                    : e.key === 'End'
                      ? shown.length - 1
                      : null
            if (to !== null) {
              e.preventDefault()
              move(to)
            } else if (e.key === 'Enter' && target) {
              e.preventDefault()
              choose(target.value)
            }
          }}
        />
        <p className="sr-only" role="status" aria-live="polite">
          {shown.length === 0 ? t('language.none') : t('language.count', { count: shown.length })}
        </p>
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          aria-label={title}
          className="max-h-72 overflow-auto"
        >
          {shown.map((item, i) => (
            <li
              key={item.value}
              id={optionId(i)}
              role="option"
              aria-selected={item.value === value}
              data-testid={`language-${item.value}`}
              data-active={i === current || undefined}
              className={cn(
                'flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm',
                i === current && 'bg-accent text-accent-foreground',
              )}
              onMouseMove={() => setActive(i)}
              onClick={() => choose(item.value)}
            >
              <span className="flex min-w-0 flex-1 flex-col">
                <span
                  lang={item.locale ?? undefined}
                  dir={item.locale ? localeDir(item.locale) : undefined}
                >
                  {item.label}
                </span>
                {item.locale && localeEnglishName(item.locale) !== item.label && (
                  <span className="text-muted-foreground text-xs">
                    {localeEnglishName(item.locale)}
                  </span>
                )}
              </span>
              {item.value === value && <Check aria-hidden className="size-4" />}
            </li>
          ))}
        </ul>
        {shown.length === 0 && (
          <p className="text-muted-foreground px-2 text-sm">{t('language.none')}</p>
        )}
      </DialogContent>
    </Dialog>
  )
}

/** A button showing the current choice that opens the searchable picker. */
export function LanguagePickerButton({
  value,
  label,
  locales,
  extras,
  onSelect,
  title,
  testId,
  id,
  size = 'sm',
  disabled,
  labelledBy,
  leading,
}: {
  value: string
  /** Text of the current choice, in the interface language when it is not a locale. */
  label: string
  locales: readonly Locale[]
  extras?: PickerExtra[]
  onSelect: (value: string) => void
  title: string
  testId?: string
  id?: string
  size?: 'sm' | 'default'
  disabled?: boolean
  /** Id of a visible label elsewhere; the button is then named by it and its current value. */
  labelledBy?: string
  leading?: React.ReactNode
}) {
  const [open, setOpen] = useState(false)
  const ownId = useId()
  const buttonId = id ?? ownId
  return (
    <>
      <Button
        id={buttonId}
        type="button"
        variant="outline"
        size={size}
        disabled={disabled}
        data-testid={testId}
        aria-haspopup="dialog"
        aria-labelledby={labelledBy ? `${labelledBy} ${buttonId}` : undefined}
        onClick={() => setOpen(true)}
      >
        {leading} {label}
      </Button>
      <LanguagePicker
        open={open}
        onOpenChange={setOpen}
        locales={locales}
        extras={extras}
        value={value}
        onSelect={onSelect}
        title={title}
      />
    </>
  )
}
