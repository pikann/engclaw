import { useId, useState, type FormEvent } from 'react'
import { CheckCircle2, FileUp, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { SUPPORTED_LOCALES } from '@engclaw/i18n'
import type { DictionaryImportPreview, InstalledDictionary } from '@engclaw/ipc-contract'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Progress } from '@/components/ui/progress'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { importErrorKey, importPercent, languageName } from '@/lib/dictionaries'
import { formatNumber } from '@/lib/format'
import { useDictionaryImport, type ImportChoice } from '@/lib/use-dictionary-import'
import { cn } from '@/lib/utils'

const FORMATS = { stardict: 'StarDict', mdict: 'MDict', mobi: 'Kindle' } as const

/** Names what was found and asks which languages it is between, before anything is installed. */
function ConfirmImport({
  preview,
  onConfirm,
  onCancel,
}: {
  preview: DictionaryImportPreview
  onConfirm: (choice: ImportChoice) => void
  onCancel: () => void
}) {
  const { t, i18n } = useTranslation()
  const nameId = useId()
  const fromId = useId()
  const toId = useId()
  const [name, setName] = useState(preview.name)
  const [from, setFrom] = useState(preview.learningLanguage)
  const [to, setTo] = useState(preview.targetLanguage)
  const targets = [...new Set([preview.targetLanguage, ...SUPPORTED_LOCALES])]
    .map((tag) => ({ tag, label: languageName(tag, i18n.language) }))
    .sort((a, b) => a.label.localeCompare(b.label, i18n.language))
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (name.trim()) onConfirm({ name: name.trim(), learningLanguage: from, targetLanguage: to })
  }
  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <form className="space-y-4" onSubmit={submit}>
          <DialogTitle>{t('dictionaries.confirm.title')}</DialogTitle>
          <DialogDescription>
            {FORMATS[preview.format]} ·{' '}
            {t('dictionaries.entries', {
              count: preview.entries,
              formatted: formatNumber(preview.entries, i18n.language),
            })}
          </DialogDescription>
          {preview.samples.length > 0 && (
            <p className="text-muted-foreground text-xs wrap-break-word" dir="auto">
              {preview.samples.join(' · ')}
            </p>
          )}
          <div className="space-y-1.5">
            <Label htmlFor={nameId}>{t('dictionaries.confirm.name')}</Label>
            <Input
              id={nameId}
              value={name}
              maxLength={120}
              dir="auto"
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label id={fromId}>{t('dictionaries.confirm.from')}</Label>
            <Select value={from} onValueChange={(v) => setFrom(v as typeof from)}>
              <SelectTrigger className="w-full" aria-labelledby={fromId}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="en">{t('learning.en')}</SelectItem>
                <SelectItem value="zh">{t('learning.zh')}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label id={toId}>{t('dictionaries.confirm.to')}</Label>
            <Select value={to} onValueChange={setTo}>
              <SelectTrigger className="w-full" aria-labelledby={toId}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper" className="max-h-64">
                {targets.map(({ tag, label }) => (
                  <SelectItem key={tag} value={tag}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <p className="text-muted-foreground text-xs">
            {t('screens.onboarding.dictionary.importFormats')}
          </p>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onCancel}>
              {t('models.cancel')}
            </Button>
            <Button type="submit" disabled={!name.trim()} data-testid="dictionary-import-confirm">
              {t('history.import')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/**
 * Choose or drop dictionary files, confirm the language pair, follow the import. Shared by
 * Settings and first-run setup.
 */
export function DictionaryImport({
  onImported,
}: {
  onImported?: (dictionary: InstalledDictionary) => void
}) {
  const { t } = useTranslation()
  const { state, busy, pick, drop, start, cancel } = useDictionaryImport(onImported)
  const [over, setOver] = useState(false)
  const percent =
    state.step === 'reading' || state.step === 'importing' ? importPercent(state.progress) : null
  const working = state.step === 'reading' || state.step === 'importing'

  return (
    <div className="space-y-2">
      <div
        data-testid="dictionary-drop"
        className={cn(
          'flex flex-wrap items-center gap-3 rounded-lg border border-dashed p-3',
          over && 'border-primary bg-primary-soft',
        )}
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes('Files')) return
          e.preventDefault()
          setOver(!busy)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setOver(false)
          if (!busy) void drop([...e.dataTransfer.files])
        }}
      >
        <FileUp className="text-muted-foreground size-5 shrink-0" aria-hidden="true" />
        <div className="min-w-0 flex-1 basis-60">
          <p className="text-sm font-medium">{t('screens.onboarding.dictionary.importTitle')}</p>
          <p className="text-muted-foreground text-xs">
            {t('screens.onboarding.dictionary.importFormats')}
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={busy}
          data-testid="dictionary-import"
          onClick={() => void pick()}
        >
          {t('screens.onboarding.dictionary.chooseFile')}
        </Button>
      </div>
      {working && (
        <div className="flex items-end gap-2" data-testid="dictionary-importing">
          <div className="min-w-0 flex-1 space-y-1.5">
            <p className="text-muted-foreground text-xs" role="status">
              {t(
                state.step === 'reading'
                  ? 'dictionaries.import.reading'
                  : 'screens.onboarding.dictionary.importProgress',
              )}
            </p>
            <Progress
              value={percent}
              aria-label={t('screens.onboarding.dictionary.importProgress')}
              className={cn(percent === null && 'animate-pulse')}
            />
          </div>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t('models.cancel')}
            data-testid="dictionary-import-cancel"
            onClick={cancel}
          >
            <X aria-hidden="true" />
          </Button>
        </div>
      )}
      {state.step === 'failed' && (
        <Alert variant="error" data-testid="dictionary-import-error">
          {state.file && <span className="font-medium">{state.file}: </span>}
          {t(importErrorKey(state.code))}
        </Alert>
      )}
      {state.step === 'done' && (
        <p
          role="status"
          className="bg-success-soft text-success-soft-foreground flex items-center gap-2 rounded-md p-3 text-sm"
        >
          <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
          {t('dictionaries.import.done', { name: state.dictionary.name })}
        </p>
      )}
      {state.step === 'confirm' && (
        <ConfirmImport
          key={state.token}
          preview={state.preview}
          onConfirm={(choice) => void start(choice)}
          onCancel={cancel}
        />
      )}
    </div>
  )
}
