import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { formatBytes } from './format'

/** The "change folder" action of the download screens, with what to tell the user afterwards. */
export function useModelsFolder(onChosen: () => void | Promise<void>) {
  const { t } = useTranslation()
  const [error, setError] = useState<string | null>(null)
  const [changed, setChanged] = useState(false)
  const choose = async (): Promise<void> => {
    setError(null)
    const res = await window.engclaw.models.chooseDir()
    if (res.status === 'rejected')
      setError(
        res.reason === 'NOT_WRITABLE'
          ? t('models.dl.folderNotWritable', { dir: res.info.dir })
          : t('models.dl.folderNoSpace', {
              needed: formatBytes(res.neededBytes),
              free: formatBytes(res.info.freeBytes),
            }),
      )
    if (res.status === 'chosen') {
      setChanged(true)
      await onChosen()
    }
  }
  return { choose, error, moved: changed && !error }
}
