import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { DeckSet, DeckSetImportPreview } from '@engclaw/ipc-contract'
import { useDeckApi } from '@/components/flashcards/deck-api'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

/**
 * The preview of a CSV file before it becomes a set (ENGC-279): its name (editable), how many
 * cards are new or already in the deck, and the rows left out. Cancel saves nothing.
 */
export function ImportSetDialog({
  preview,
  onOpenChange,
  onImported,
}: {
  preview: DeckSetImportPreview | null
  onOpenChange: (open: boolean) => void
  onImported: (set: DeckSet, notice: string) => void
}) {
  const { t } = useTranslation()
  const api = useDeckApi()
  const [name, setName] = useState('')
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!preview) return
    setName(preview.name)
    setFailed(false)
    setBusy(false)
  }, [preview])

  const save = async (): Promise<void> => {
    if (!preview) return
    setBusy(true)
    try {
      const res = await api.saveImport({ token: preview.token, name })
      const notice = [
        t('dict.deck.share.imported', { count: res.created + res.linked, set: res.set.name }),
        res.linked ? t('dict.deck.share.importedExisting', { count: res.linked }) : '',
      ]
        .filter(Boolean)
        .join(' ')
      onImported(res.set, notice)
      onOpenChange(false)
    } catch {
      setFailed(true)
      setBusy(false)
    }
  }

  const more = preview ? preview.skippedTotal - preview.skipped.length : 0
  return (
    <Dialog open={preview !== null} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[calc(100vh-1.5rem)] max-w-[min(28rem,calc(100vw-1.5rem))] overflow-y-auto"
        data-testid="deck-import-dialog"
      >
        {preview && (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault()
              if (name.trim() && !busy) void save()
            }}
          >
            <DialogTitle>{t('dict.deck.share.importTitle')}</DialogTitle>
            <DialogDescription>{t('dict.deck.share.importHint')}</DialogDescription>
            <div className="space-y-1.5">
              <Label htmlFor="deck-import-name">{t('dict.deck.share.name')}</Label>
              <Input
                id="deck-import-name"
                data-testid="deck-import-name"
                value={name}
                maxLength={100}
                autoFocus
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <ul className="space-y-1 text-sm" data-testid="deck-import-summary">
              <li className="font-medium">
                {t('dict.deck.share.cards', { count: preview.cards })}
              </li>
              <li className="text-muted-foreground">
                {t('dict.deck.share.fresh', { count: preview.fresh })}
              </li>
              {preview.existing > 0 && (
                <li className="text-muted-foreground">
                  {t('dict.deck.share.existing', { count: preview.existing })}
                </li>
              )}
              {preview.duplicates > 0 && (
                <li className="text-muted-foreground">
                  {t('dict.deck.share.duplicates', { count: preview.duplicates })}
                </li>
              )}
            </ul>
            {preview.cards === 0 && (
              <p role="alert" className="text-destructive text-sm" data-testid="deck-import-none">
                {t('dict.deck.share.noValidRows')}
              </p>
            )}
            {preview.skippedTotal > 0 && (
              <div className="space-y-1 text-sm" data-testid="deck-import-skipped">
                <p className="font-medium">
                  {t('dict.deck.share.skipped', { count: preview.skippedTotal })}
                </p>
                <ul className="text-muted-foreground list-disc space-y-0.5 ps-5">
                  {preview.skipped.map((s) => (
                    <li key={s.row}>
                      {t('dict.deck.share.skippedRow', {
                        row: s.row,
                        reason: t(`dict.deck.share.reason.${s.reason}`),
                      })}
                    </li>
                  ))}
                  {more > 0 && <li>{t('dict.deck.share.skippedMore', { count: more })}</li>}
                </ul>
              </div>
            )}
            {failed && (
              <p role="alert" className="text-destructive text-sm">
                {t('dict.deck.share.failed')}
              </p>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                {t('dict.deck.share.cancel')}
              </Button>
              <Button
                type="submit"
                disabled={!name.trim() || busy || failed || preview.cards === 0}
                data-testid="deck-import-save"
              >
                {t('dict.deck.share.save')}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
