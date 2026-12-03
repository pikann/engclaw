import { useId, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'

/**
 * One dictionary. As on a Kindle, several can be in use; the default answers first and the lookup
 * can switch to the others. Shared by Settings and first-run setup.
 */
export function DictionaryRow({
  id,
  name,
  line,
  meta,
  badge,
  on,
  isDefault,
  only,
  onToggle,
  onDefault,
  children,
}: {
  id: string
  name: string
  /** What it translates, e.g. "English → Vietnamese". */
  line: string
  /** Size, licence and the like. */
  meta: string
  badge?: string
  on: boolean
  isDefault: boolean
  /** The last one in use cannot be switched off. */
  only: boolean
  onToggle: (on: boolean) => void
  onDefault: () => void
  /** Further actions and states, below the description. */
  children?: ReactNode
}) {
  const { t } = useTranslation()
  const nameId = useId()
  const metaId = useId()
  return (
    <li
      data-testid={`dictionary-${id}`}
      className={cn(
        'bg-card flex flex-wrap items-start gap-3 rounded-lg border p-3',
        isDefault && 'border-primary bg-primary-soft',
      )}
    >
      <Switch
        className="mt-0.5"
        checked={on}
        disabled={on && only}
        onCheckedChange={onToggle}
        aria-labelledby={nameId}
        aria-describedby={metaId}
      />
      <div className="min-w-0 flex-1 basis-60 space-y-0.5">
        <p className="flex flex-wrap items-center gap-2 text-sm">
          <span id={nameId} className="font-semibold wrap-break-word" dir="auto">
            {name}
          </span>
          {badge && <Badge variant="secondary">{badge}</Badge>}
        </p>
        <p className="text-sm">{line}</p>
        <p id={metaId} className="text-muted-foreground text-xs wrap-break-word">
          {meta}
        </p>
        {children}
      </div>
      {isDefault ? (
        <Badge>{t('screens.onboarding.dictionary.default')}</Badge>
      ) : (
        on && (
          <Button
            variant="outline"
            size="xs"
            aria-label={t('screens.onboarding.dictionary.setDefaultFor', { name })}
            onClick={onDefault}
          >
            {t('screens.onboarding.dictionary.setDefault')}
          </Button>
        )
      )}
    </li>
  )
}
