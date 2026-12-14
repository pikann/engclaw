import { Trash2, X } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { WritingSummary } from '@engclaw/ipc-contract'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import type { WritingSession } from '@/lib/writing-session'
import { cn } from '@/lib/utils'

const title = (piece: WritingSummary): string =>
  (piece.question.trim() || piece.preview.trim()).split('\n')[0] ?? ''

/** Every saved piece, newest first (ENGC-327). */
export function PiecesPanel({
  session,
  current,
  onClose,
  className,
}: {
  session: WritingSession
  current: string
  onClose: () => void
  className?: string
}) {
  const { t, i18n } = useTranslation()
  const [pieces, setPieces] = useState<WritingSummary[] | null>(null)
  const [deleting, setDeleting] = useState<WritingSummary | null>(null)
  const load = useCallback(async () => {
    await session.flush()
    setPieces(await window.engclaw.writing.list())
  }, [session])
  useEffect(() => void load(), [load, current])

  return (
    <aside
      aria-label={t('writing.history')}
      data-testid="writing-pieces"
      className={cn('flex min-h-0 flex-col gap-2 overflow-auto p-3', className)}
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold">{t('writing.history')}</h2>
        <Button size="icon-sm" variant="ghost" aria-label={t('writing.close')} onClick={onClose}>
          <X />
        </Button>
      </div>
      {pieces?.length === 0 && (
        <p className="text-muted-foreground text-sm">{t('writing.historyEmpty')}</p>
      )}
      <ul className="space-y-2">
        {pieces?.map((piece) => {
          const name = title(piece) || t('writing.untitled')
          return (
            <li key={piece.id} className="bg-card flex items-start gap-1 rounded-xl border p-1">
              <button
                type="button"
                data-testid="writing-piece"
                aria-current={piece.id === current}
                onClick={() => void session.open(piece.id)}
                className="hover:bg-primary-soft focus-visible:ring-ring/50 aria-[current=true]:bg-primary-soft min-w-0 flex-1 rounded-lg p-2 text-start text-sm outline-none focus-visible:ring-[3px]"
              >
                <span dir="auto" className="line-clamp-2 font-medium wrap-break-word">
                  {name}
                </span>
                <span className="text-muted-foreground block text-xs">
                  {t(`writing.types.${piece.type}`)} ·{' '}
                  {new Date(piece.updatedAt).toLocaleDateString(i18n.language)}
                  {piece.overall !== null &&
                    ` · ${t('writing.band', { band: piece.overall.toLocaleString(i18n.language) })}`}
                </span>
              </button>
              <Button
                size="icon-sm"
                variant="ghost"
                data-testid="writing-delete"
                aria-label={t('writing.deleteOf', { text: name })}
                onClick={() => setDeleting(piece)}
              >
                <Trash2 />
              </Button>
            </li>
          )
        })}
      </ul>
      <AlertDialog open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('writing.deleteTitle')}</AlertDialogTitle>
            <AlertDialogDescription>{t('writing.deleteBody')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel variant="outline">{t('translator.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              data-testid="writing-delete-confirm"
              onClick={() => {
                if (deleting) void session.remove(deleting.id).then(load)
              }}
            >
              {t('writing.delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </aside>
  )
}
