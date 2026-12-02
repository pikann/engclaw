import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useModelDownload } from '@/components/download-models'
import { HomeLauncher } from '@/components/home/home-launcher'
import { useLearningLanguage } from '@/lib/learning-language'
import { homeNotice } from '@/lib/model-download'
import { useLlmStatus } from '@/lib/use-llm-status'
import { useModelQueue } from '@/lib/use-model-queue'
import { useModels } from '@/lib/use-models'
import { useOnline } from '@/lib/use-online'

export function Home() {
  const learning = useLearningLanguage()
  const { models, progress, refresh } = useModels()
  const queue = useModelQueue()
  const online = useOnline()
  const provider = useLlmStatus()
  const download = useModelDownload(() => void refresh())

  // A run that started or ended elsewhere changes what is installed.
  const { run, finished } = queue
  useEffect(() => {
    void refresh()
  }, [run, finished, refresh])

  return (
    <>
      <HomeLauncher
        data={{
          learning,
          offline: !online,
          // Unknown yet is not "none": no label flashes while the status is read.
          noProvider: provider?.kind === 'none',
          notice: homeNotice(models, progress, queue, online),
        }}
        onDownload={download.open}
      />
      {download.dialog}
    </>
  )
}

export function ComingSoon() {
  const { t } = useTranslation()
  return (
    <section className="mx-auto max-w-2xl space-y-2" data-testid="coming-soon">
      <h2 className="text-xl font-semibold">{t('screens.shell.comingSoon')}</h2>
      <p className="text-muted-foreground">{t('screens.shell.comingSoonBody')}</p>
    </section>
  )
}
