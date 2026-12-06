import { useTranslation } from 'react-i18next'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { keysLabel } from '../../../shared/shortcuts/label'
import { actionsIn, SCOPE_LABEL, type Scope } from '../../../shared/shortcuts/registry'

/** The keyboard cheat sheet: the actions of the screen's scopes, opened with `?`. */
export function ShortcutHelp({
  open,
  onOpenChange,
  scopes,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Innermost first, as given to `useShortcuts`. */
  scopes: readonly Scope[]
}) {
  const { t } = useTranslation()
  const groups = scopes
    .map((scope) => ({
      scope,
      actions: actionsIn(scope).filter((a) => a.id !== 'app.shortcutsMod'),
    }))
    .filter((g) => g.actions.length > 0)
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-testid="shortcut-help"
        className="max-h-[80vh] overflow-y-auto sm:max-w-md"
      >
        <DialogTitle>{t('shortcuts.title')}</DialogTitle>
        <DialogDescription>{t('shortcuts.hint')}</DialogDescription>
        {groups.map(({ scope, actions }) => (
          <section key={scope} aria-labelledby={`shortcut-scope-${scope}`} className="space-y-1.5">
            <h3 id={`shortcut-scope-${scope}`} className="text-sm font-semibold">
              {t(SCOPE_LABEL[scope])}
            </h3>
            <dl className="divide-border divide-y text-sm">
              {actions.map((a) => (
                <div key={a.id} className="flex items-center justify-between gap-4 py-1.5">
                  <dt>{t(a.label)}</dt>
                  <dd>
                    <kbd dir="ltr" className="rounded-md border px-2 py-0.5 text-xs">
                      {a.id === 'app.shortcuts' ? `${keysLabel(a)}  ·  Ctrl/⌘ /` : keysLabel(a)}
                    </kbd>
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </DialogContent>
    </Dialog>
  )
}
