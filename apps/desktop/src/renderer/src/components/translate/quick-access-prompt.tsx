import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from '@/components/ui/dialog'
import { useQuickAccess } from '@/lib/use-quick-access'

/** Asked once, on the first visit to Translate. Closing it counts as "Not now". */
export function QuickAccessPrompt() {
  const { t } = useTranslation()
  const state = useQuickAccess()
  const [answered, setAnswered] = useState(false)
  const open =
    !answered && !!state && state.tray && !state.settings.asked && !state.settings.enabled
  const answer = (enabled: boolean) => {
    setAnswered(true)
    void window.engclaw.quick.update({ asked: true, ...(enabled && { enabled }) })
  }
  return (
    <Dialog open={open} onOpenChange={(next) => !next && answer(false)}>
      <DialogContent data-testid="quick-access-prompt">
        <DialogTitle>{t('translator.access.promptTitle')}</DialogTitle>
        <DialogDescription>{t('translator.access.promptBody')}</DialogDescription>
        <p className="text-muted-foreground text-xs">{t('translator.access.promptLater')}</p>
        <DialogFooter className="flex-wrap">
          <Button variant="outline" data-testid="quick-access-no" onClick={() => answer(false)}>
            {t('translator.access.promptNo')}
          </Button>
          <Button data-testid="quick-access-yes" onClick={() => answer(true)}>
            {t('translator.access.promptYes')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
