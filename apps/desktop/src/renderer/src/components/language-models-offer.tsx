import { Download } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useModelDownload } from '@/components/download-models'
import { Button } from '@/components/ui/button'
import { formatBytes } from '@/lib/format'
import { useLearningLanguage } from '@/lib/learning-language'
import { useModels } from '@/lib/use-models'

/**
 * After the learning language is switched, offers the models the new one is missing or has an
 * update for. It never blocks the page and never downloads without the download prompt.
 */
export function LanguageModelsOffer({ switched }: { switched: boolean }) {
  const { t } = useTranslation()
  // The page below the app chrome is remounted per language, so this starts afresh each time.
  const language = useLearningLanguage()
  const [dismissed, setDismissed] = useState(false)
  const { models, refresh } = useModels()
  const download = useModelDownload(() => void refresh())

  const missing = models?.filter((m) => m.state !== 'ready') ?? []
  const downloading = missing.some((m) => m.state === 'downloading')
  const update = missing.some((m) => m.updateAvailable)
  const size = formatBytes(missing.reduce((n, m) => n + m.sizeBytes, 0))
  const show = switched && !dismissed && !downloading && missing.length > 0
  return (
    <>
      {show && (
        <div
          role="status"
          data-testid="language-models-offer"
          className="border-warning bg-warning-soft text-warning-soft-foreground flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b px-6 py-2 text-sm"
        >
          <p className="min-w-0 flex-1 basis-60">
            {t(update ? 'models.offer.update' : 'models.offer.missing', {
              language: t(`learning.${language}`),
            })}
          </p>
          <Button size="sm" data-testid="language-models-offer-download" onClick={download.open}>
            <Download />
            {t(update ? 'screens.launcher.update' : 'models.dl.start', { size })}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setDismissed(true)}>
            {t('models.dl.notNow')}
          </Button>
        </div>
      )}
      {download.dialog}
    </>
  )
}
