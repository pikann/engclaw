import { useTranslation } from 'react-i18next'
import type { PracticeVoice } from '@engclaw/ipc-contract'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { choosePracticeVoice, usePracticeVoice } from '@/lib/practice-voice'

const VOICES = ['female', 'male'] as const satisfies readonly PracticeVoice[]

/** Female or male English voice: what the learner hears and what recordings are scored against. */
export function PracticeVoiceSwitch({
  labelledBy,
}: {
  /** Id of the setting's visible label. */
  labelledBy: string
}) {
  const { t } = useTranslation()
  const voice = usePracticeVoice()
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      size="sm"
      value={voice}
      data-testid="practice-voice"
      aria-labelledby={labelledBy}
      onValueChange={(v) => v && void choosePracticeVoice(v as PracticeVoice)}
    >
      {VOICES.map((v) => (
        <ToggleGroupItem key={v} value={v} data-testid={`practice-voice-${v}`}>
          {t(`voice.${v}`)}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}
