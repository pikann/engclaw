import { useState } from 'react'
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { InstalledDictionary, LearningLanguage } from '@engclaw/ipc-contract'
import { DictionaryRow } from '@/components/dictionaries/dictionary-row'
import { metaText, originKey, pairText } from '@/components/dictionaries/dictionary-text'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { PackStatus } from '@/components/dictionaries/pack-download'
import { isLastInUse } from '@/lib/dictionaries'
import { formatBytes, isolateLtr } from '@/lib/format'
import type { useDictionaryPacks } from '@/lib/use-dictionary-packs'
import type { useDictionaries } from '@/lib/use-dictionaries'

/** The installed dictionaries of one learning language, in lookup order. */
export function DictionaryList({
  language,
  dictionaries,
  downloads,
  label,
}: {
  language: LearningLanguage
  dictionaries: ReturnType<typeof useDictionaries>
  /** The pack downloads, for installed packs that have a newer version. */
  downloads?: ReturnType<typeof useDictionaryPacks>
  label: string
}) {
  const { t, i18n } = useTranslation()
  const [deleting, setDeleting] = useState<InstalledDictionary | null>(null)
  const { list, failed, refresh } = dictionaries

  if (failed)
    return (
      <Alert variant="error">
        {t('dictionaries.listFailed')}{' '}
        <Button variant="outline" size="xs" onClick={() => void refresh()}>
          {t('screens.onboarding.retry')}
        </Button>
      </Alert>
    )
  if (!list) return <Skeleton className="h-20 rounded-lg" />

  return (
    <>
      <ul aria-label={label} className="space-y-2" data-testid={`dictionaries-${language}`}>
        {list.map((d, i) => {
          const { name } = d
          const update = downloads?.packs?.find((p) => p.id === d.id && p.updateAvailable)
          return (
            <DictionaryRow
              key={d.id}
              id={d.id}
              name={name}
              line={pairText(i18n.language, d)}
              meta={metaText(t, i18n.language, d)}
              badge={t(originKey(d.origin))}
              on={d.enabled}
              isDefault={d.isDefault}
              only={isLastInUse(list, d.id)}
              onToggle={(on) => void dictionaries.setEnabled(d.id, on)}
              onDefault={() => void dictionaries.setDefault(d.id)}
            >
              {update && downloads && (
                <>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <span className="text-sm" data-testid={`update-${d.id}`}>
                      {t('models.updateAvailable')}
                    </span>
                    {!update.downloading && (
                      <Button
                        variant="outline"
                        size="xs"
                        aria-label={`${t('models.update')}: ${name}`}
                        onClick={() => void downloads.download(d.id)}
                      >
                        {t('models.update')} ·{' '}
                        {isolateLtr(formatBytes(update.sizeBytes, i18n.language))}
                      </Button>
                    )}
                  </div>
                  <PackStatus pack={update} downloads={downloads} />
                </>
              )}
              {(list.length > 1 || d.origin !== 'builtin') && (
                <div className="flex flex-wrap gap-1 pt-1">
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    disabled={i === 0}
                    aria-label={t('dictionaries.moveUp', { name })}
                    onClick={() => void dictionaries.move(d.id, -1)}
                  >
                    <ArrowUp aria-hidden="true" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    disabled={i === list.length - 1}
                    aria-label={t('dictionaries.moveDown', { name })}
                    onClick={() => void dictionaries.move(d.id, 1)}
                  >
                    <ArrowDown aria-hidden="true" />
                  </Button>
                  {d.origin !== 'builtin' && (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`${t('models.remove')}: ${name}`}
                      onClick={() => setDeleting(d)}
                    >
                      <Trash2 aria-hidden="true" />
                    </Button>
                  )}
                </div>
              )}
            </DictionaryRow>
          )
        })}
      </ul>
      <Dialog open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)}>
        <DialogContent>
          <DialogTitle>{`${t('models.remove')}: ${deleting?.name ?? ''}`}</DialogTitle>
          <DialogDescription>
            {t(
              deleting?.origin === 'imported'
                ? 'dictionaries.deleteImported'
                : 'dictionaries.deletePack',
            )}
          </DialogDescription>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">{t('models.cancel')}</Button>
            </DialogClose>
            <Button
              variant="destructive"
              data-testid="dictionary-delete-confirm"
              onClick={() => {
                if (deleting) void dictionaries.remove(deleting.id)
                setDeleting(null)
              }}
            >
              {t('models.remove')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
