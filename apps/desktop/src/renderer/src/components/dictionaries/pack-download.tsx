import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { DictionaryPack } from '@engclaw/ipc-contract'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { packErrorKey } from '@/lib/dictionary-packs'
import { formatBytes, isolateLtr } from '@/lib/format'
import type { useDictionaryPacks } from '@/lib/use-dictionary-packs'

/** The download of one pack: its progress with a way to stop it, or why it failed. */
export function PackStatus({
  pack,
  downloads,
}: {
  pack: DictionaryPack
  downloads: ReturnType<typeof useDictionaryPacks>
}) {
  const { t, i18n } = useTranslation()
  const progress = downloads.progress[pack.id]
  const error = downloads.errors[pack.id]
  if (error) return <Alert variant="error">{t(packErrorKey(error))}</Alert>
  if (!pack.downloading) return null
  const received = progress?.receivedBytes ?? 0
  const total = progress?.totalBytes || pack.sizeBytes
  return (
    <div className="flex items-end gap-2 pt-1" data-testid={`pack-progress-${pack.id}`}>
      <div className="min-w-0 flex-1 space-y-1">
        <Progress
          value={total ? Math.round((100 * received) / total) : 0}
          aria-label={t('models.dl.progressLabel')}
        />
        <p className="text-muted-foreground text-xs tabular-nums">
          {progress?.phase === 'verifying'
            ? t('models.verifying')
            : t('models.progress', {
                received: isolateLtr(formatBytes(received, i18n.language)),
                total: isolateLtr(formatBytes(total, i18n.language)),
              })}
        </p>
      </div>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`${t('models.cancel')}: ${pack.name}`}
        onClick={() => downloads.cancel(pack.id)}
      >
        <X aria-hidden="true" />
      </Button>
    </div>
  )
}
