import { AlertTriangle } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { QuickAccessPatch, ShortcutError } from '@engclaw/ipc-contract'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { useQuickAccess } from '@/lib/use-quick-access'
import { cn } from '@/lib/utils'
import { acceleratorFrom, DEFAULT_SHORTCUT, shortcutLabel } from '../../../../shared/shortcut'

function Row({
  label,
  hint,
  checked,
  disabled,
  testId,
  onChange,
}: {
  label: string
  hint: string
  checked: boolean
  disabled?: boolean
  testId: string
  onChange: (checked: boolean) => void
}) {
  const id = useId()
  return (
    <div className="flex items-start gap-4 px-4 py-3.5">
      <div className="min-w-0 flex-1">
        <label htmlFor={id} className="text-sm font-medium">
          {label}
        </label>
        <p id={`${id}-hint`} className="text-muted-foreground mt-0.5 text-xs">
          {hint}
        </p>
      </div>
      <Switch
        id={id}
        data-testid={testId}
        aria-describedby={`${id}-hint`}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onChange}
      />
    </div>
  )
}

/** Settings → Quick access: the tray, the shortcut, the floating button and starting at login. */
export function QuickAccessCard() {
  const { t } = useTranslation()
  const state = useQuickAccess()
  const [recording, setRecording] = useState(false)
  const [rejected, setRejected] = useState<{ error: ShortcutError; shortcut: string } | null>(null)
  const headingId = useId()
  const actionId = useId()
  const platform = state?.platform ?? ''

  const update = async (patch: QuickAccessPatch) => {
    const result = await window.engclaw.quick.update(patch)
    setRejected(
      result.rejected && patch.shortcut
        ? { error: result.rejected, shortcut: patch.shortcut }
        : null,
    )
  }

  useEffect(() => {
    if (!recording) return
    const onKey = (e: KeyboardEvent) => {
      // Tab still leaves the recorder, so keyboard users are never trapped.
      if (e.code === 'Tab') return setRecording(false)
      e.preventDefault()
      e.stopPropagation()
      if (e.code === 'Escape') return setRecording(false)
      const accelerator = acceleratorFrom(e, platform)
      if (!accelerator) return
      setRecording(false)
      void update({ shortcut: accelerator })
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [recording, platform])

  if (!state) return null
  const { settings, tray } = state
  const on = settings.enabled && tray
  const label = (accelerator: string) => shortcutLabel(accelerator, platform)
  const problem = rejected
    ? t(`translator.access.${rejected.error}`, { shortcut: label(rejected.shortcut) })
    : state.shortcut === 'taken'
      ? t('translator.access.taken', { shortcut: label(settings.shortcut) })
      : null
  const wayland = state.floating === 'wayland'

  return (
    <section aria-labelledby={headingId} className="space-y-3" data-testid="quick-access">
      <h2 id={headingId} className="text-base font-semibold">
        {t('translator.access.title')}
      </h2>
      <div className="divide-border border-border bg-card divide-y overflow-hidden rounded-xl border shadow-xs">
        <Row
          testId="quick-access-enabled"
          label={t('translator.access.switch')}
          hint={t(tray ? 'translator.access.switchHint' : 'translator.access.noTray')}
          checked={on}
          disabled={!tray}
          onChange={(enabled) => void update({ enabled })}
        />
        <div className="space-y-2 px-4 py-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="min-w-0 flex-1 basis-40 text-sm font-medium">
              {t('translator.access.shortcut')}
            </span>
            <kbd
              dir="ltr"
              data-testid="quick-access-shortcut"
              className={cn(
                'rounded-md border px-2 py-1 text-xs',
                recording && 'border-ring ring-ring/50 ring-[3px]',
                problem && 'border-destructive',
              )}
            >
              {recording
                ? '…'
                : settings.shortcut
                  ? label(settings.shortcut)
                  : t('translator.access.disabled')}
            </kbd>
            <Button
              size="sm"
              variant="outline"
              disabled={!on}
              data-testid="quick-access-change"
              onClick={() => {
                setRejected(null)
                setRecording(true)
              }}
            >
              {t('translator.access.change')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={!on || settings.shortcut === DEFAULT_SHORTCUT}
              onClick={() => void update({ shortcut: DEFAULT_SHORTCUT })}
            >
              {t('translator.access.reset')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={!on || !settings.shortcut}
              data-testid="quick-access-off"
              onClick={() => void update({ shortcut: '' })}
            >
              {t('translator.access.turnOff')}
            </Button>
          </div>
          <p role="status" className="text-muted-foreground text-xs">
            {recording
              ? t('translator.access.recording')
              : state.shortcut === 'registered'
                ? t('translator.access.tryIt', { shortcut: label(settings.shortcut) })
                : ''}
          </p>
          {problem && (
            <p role="alert" className="text-destructive flex items-center gap-2 text-sm">
              <AlertTriangle aria-hidden className="size-4 shrink-0" />
              {problem}
            </p>
          )}
        </div>
        <Row
          testId="quick-access-floating"
          label={t('translator.access.floating')}
          hint={t(
            wayland ? 'translator.access.floatingUnsupported' : 'translator.access.floatingHint',
          )}
          checked={on && settings.floating && !wayland}
          disabled={!on || wayland}
          onChange={(floating) => void update({ floating })}
        />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3.5">
          <div className="min-w-0 flex-1 basis-48">
            <p id={actionId} className="text-sm font-medium">
              {t('translator.access.defaultAction')}
            </p>
            <p className="text-muted-foreground mt-0.5 text-xs">
              {t('translator.access.defaultActionHint')}
            </p>
          </div>
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            aria-labelledby={actionId}
            value={settings.defaultAction}
            disabled={!on}
            onValueChange={(v) => {
              if (v === 'translate' || v === 'analyze') void update({ defaultAction: v })
            }}
          >
            <ToggleGroupItem value="translate" data-testid="quick-access-action-translate">
              {t('translator.run')}
            </ToggleGroupItem>
            <ToggleGroupItem value="analyze" data-testid="quick-access-action-analyze">
              {t('translator.analysis.run')}
            </ToggleGroupItem>
          </ToggleGroup>
        </div>
        <Row
          testId="quick-access-login"
          label={t('translator.access.login')}
          hint={t('translator.access.loginHint')}
          checked={on && settings.startAtLogin}
          disabled={!on}
          onChange={(startAtLogin) => void update({ startAtLogin })}
        />
      </div>
    </section>
  )
}
