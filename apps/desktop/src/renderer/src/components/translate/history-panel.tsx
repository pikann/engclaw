import { Trash2, X } from 'lucide-react'
import { useCallback, useEffect, useId, useState, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import type { TranslationHistoryItem } from '@engclaw/ipc-contract'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { languageLabel } from '@/lib/translate-session'
import { translateSession } from '@/lib/use-translate-session'
import { cn } from '@/lib/utils'

/** Recent translations and corrections. Opening one shows its saved result without a request. */
export function HistoryPanel({ onClose, className }: { onClose: () => void; className?: string }) {
  const { t, i18n } = useTranslation()
  const session = translateSession()
  // Read again when a translation or an analysis finishes.
  const phase = useSyncExternalStore(
    session.subscribe,
    () => `${session.get().phase}/${session.get().analysis.phase}`,
  )
  const [items, setItems] = useState<TranslationHistoryItem[]>([])
  const [saving, setSaving] = useState<boolean | null>(null)
  const switchId = useId()

  const load = useCallback(() => void window.engclaw.translate.history().then(setItems), [])
  useEffect(() => {
    if (!phase.includes('running')) load()
  }, [load, phase])
  useEffect(() => {
    void window.engclaw.app.getSettings().then((s) => setSaving(s.saveTranslations))
  }, [])

  const name = (tag: string) => languageLabel(tag, i18n.language)

  return (
    <aside
      aria-label={t('translator.history.recent')}
      data-testid="translate-history"
      className={cn('bg-card flex min-h-0 flex-col', className)}
    >
      <div className="flex items-center gap-2 p-3">
        <h2 className="min-w-0 flex-1 text-sm font-semibold">{t('translator.history.recent')}</h2>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t('translator.history.close')}
          onClick={onClose}
        >
          <X />
        </Button>
      </div>
      <div className="flex items-center justify-between gap-2 border-y px-3 py-2 text-sm">
        <label htmlFor={switchId}>{t('translator.history.save')}</label>
        <Switch
          id={switchId}
          data-testid="translate-history-save"
          checked={saving ?? true}
          disabled={saving === null}
          onCheckedChange={(value) =>
            void window.engclaw.app
              .updateSettings({ saveTranslations: value })
              .then((s) => setSaving(s.saveTranslations))
          }
        />
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        {saving === false && (
          <p role="status" className="text-muted-foreground p-3 text-sm">
            {t('translator.history.off')}
          </p>
        )}
        {items.length === 0 ? (
          <p className="text-muted-foreground p-3 text-sm">{t('translator.history.empty')}</p>
        ) : (
          <ul className="divide-y">
            {items.map((item) => (
              <li key={item.id} className="flex items-start gap-1 p-2">
                <button
                  type="button"
                  data-testid="translate-history-item"
                  data-kind={item.kind}
                  className="hover:bg-primary-soft focus-visible:ring-ring min-w-0 flex-1 rounded-md p-1 text-start text-sm outline-none focus-visible:ring-2"
                  onClick={() => session.show(item)}
                >
                  <span dir="auto" className="block truncate">
                    {item.text}
                  </span>
                  <span className="text-muted-foreground block truncate text-xs">
                    {item.kind === 'analysis'
                      ? `${t('translator.history.analysis')}${item.result.language ? ` · ${name(item.result.language)}` : ''}`
                      : item.result.sameLanguage
                        ? t('translator.history.correction')
                        : `${item.result.sourceLanguage ? name(item.result.sourceLanguage) : t('translator.detect')} → ${name(item.target)}`}
                    {item.context && ` · ${item.context}`}
                  </span>
                </button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  data-testid="translate-history-delete"
                  aria-label={t('translator.history.deleteOf', { text: item.text.slice(0, 60) })}
                  onClick={() => void window.engclaw.translate.deleteHistory(item.id).then(load)}
                >
                  <Trash2 />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="border-t p-2">
        <Button
          variant="outline"
          size="sm"
          className="w-full"
          data-testid="translate-history-clear"
          disabled={items.length === 0}
          onClick={() => void window.engclaw.translate.clearHistory().then(load)}
        >
          {t('translator.history.clear')}
        </Button>
      </div>
    </aside>
  )
}
