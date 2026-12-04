import { useTranslation } from 'react-i18next'
import type { PracticeVoice } from '@engclaw/ipc-contract'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { choosePracticeVoice, usePracticeVoice } from '@/lib/practice-voice'

const VOICES = ['female', 'male'] as const satisfies readonly PracticeVoice[]

/** Female or male English voice: what the learner hears and what recordings are scored against. */
export function PracticeVoiceSwitch({
  labelledBy,
  describedBy,
  disabled = false,
  testId = 'practice-voice',
}: {
  /** Id of a visible label; without it the group names itself. */
  labelledBy?: string
  describedBy?: string
  disabled?: boolean
  testId?: string
}) {
  const { t } = useTranslation()
  const voice = usePracticeVoice()
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      size="sm"
      value={voice}
      disabled={disabled}
      data-testid={testId}
      aria-describedby={describedBy}
      {...(labelledBy ? { 'aria-labelledby': labelledBy } : { 'aria-label': t('voice.label') })}
      onValueChange={(v) => v && void choosePracticeVoice(v as PracticeVoice)}
    >
      {VOICES.map((v) => (
        <ToggleGroupItem key={v} value={v} data-testid={`${testId}-${v}`}>
          {t(`voice.${v}`)}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}
