import { useCallback, useEffect, useState } from 'react'
import type { ModelsDiskInfo } from '@engclaw/ipc-contract'
import { ModelsStepView } from '@/components/onboarding/models-step-view'
import type { StepProps } from '@/components/onboarding/onboarding-steps'
import { modelsView } from '@/lib/models-view'
import { useModelQueue } from '@/lib/use-model-queue'
import { useModels } from '@/lib/use-models'
import { useModelsFolder } from '@/lib/use-models-folder'
import { useOnline } from '@/lib/use-online'

/**
 * Speech models of the chosen learning language: download or update them, only when asked. The
 * download belongs to the shared queue, so it carries on after this step.
 */
export function ModelsStep({ steps, upgrade, onBack, onNext, onDismiss }: StepProps) {
  const { models, refresh } = useModels()
  const queue = useModelQueue()
  const online = useOnline()
  const [disk, setDisk] = useState<ModelsDiskInfo | null>(null)
  const lookAtDisk = useCallback(() => void window.engclaw.models.diskInfo().then(setDisk), [])
  const folder = useModelsFolder(async () => {
    queue.reset()
    await refresh()
    lookAtDisk()
  })

  // Free space and what is installed change whenever a run starts, stops or ends.
  const { run, removing, finished } = queue
  useEffect(() => {
    void refresh()
    lookAtDisk()
  }, [run, removing, finished, refresh, lookAtDisk])

  const view = modelsView(models, disk, queue, online)
  const missing = models?.filter((m) => m.state !== 'ready') ?? []
  return (
    <ModelsStepView
      live
      view={{ ...view, folder }}
      steps={steps}
      upgrade={upgrade}
      onBack={onBack}
      onNext={onNext}
      onSkip={upgrade ? onDismiss : onNext}
      onDownload={() => void queue.start(missing)}
      onRemoveOld={() => void queue.removeOldAndStart(missing)}
      onResume={() => void queue.resume()}
      onPause={queue.pause}
      onCancel={() => void queue.cancel()}
      onChooseFolder={() => void folder.choose()}
    />
  )
}
