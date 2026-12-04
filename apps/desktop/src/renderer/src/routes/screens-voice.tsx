import { useTranslation } from 'react-i18next'
import { Volume2 } from 'lucide-react'
import { Choices } from '@/components/screens/gallery'
import { PracticeVoiceSwitch } from '@/components/practice-voice'
import { Button } from '@/components/ui/button'
import { addGalleryStrings } from '@/lib/gallery-strings'
import { setThemePreference, useThemePreference } from '@/lib/theme'

addGalleryStrings()

/** Dev/test-only gallery of the approved practice voice setting and quick switch (ENGC-236). */
export function ScreensVoice() {
  const { t } = useTranslation()
  const theme = useThemePreference()
  return (
    <main className="space-y-8 p-8" data-testid="screens-voice">
      <header className="flex flex-wrap items-center gap-6">
        <h1 className="text-3xl font-semibold">Practice voice (design)</h1>
        <Choices
          label={t('settings.theme')}
          testId="ds-theme"
          values={['light', 'dark']}
          value={theme === 'dark' ? 'dark' : 'light'}
          onChange={setThemePreference}
        />
      </header>

      <div className="bg-background max-w-2xl space-y-8 p-4" data-testid="voice-mock">
        <section className="space-y-3">
          <h2 className="text-base font-semibold">Settings → General</h2>
          <div className="divide-border border-border bg-card divide-y overflow-hidden rounded-xl border shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-3.5">
              <div className="min-w-0 flex-1 basis-56">
                <div id="voice-setting" className="text-sm font-medium">
                  {t('voice.label')}
                </div>
                <p className="text-muted-foreground mt-0.5 text-xs">{t('voice.hint')}</p>
              </div>
              <div className="flex items-center gap-2">
                <Button variant="ghost" size="sm">
                  <Volume2 />
                  {t('voice.sample')}
                </Button>
                <PracticeVoiceSwitch labelledBy="voice-setting" />
              </div>
            </div>
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="text-base font-semibold">Practice: next to “Hear the reference”</h2>
          <div className="border-border bg-card space-y-3 rounded-xl border p-4 shadow-xs">
            <p className="text-sm">The weather is really lovely this morning.</p>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" size="sm">
                <Volume2 />
                {t('reference.hear')}
              </Button>
              <PracticeVoiceSwitch testId="practice-voice-switch" />
            </div>
            <p className="text-muted-foreground text-xs">{t('voice.switchHint')}</p>
          </div>
        </section>
      </div>
    </main>
  )
}
