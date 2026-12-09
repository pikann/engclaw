import { notifyLlmChanged } from '@/lib/llm-events'
import { useEffect, useId, useRef, useState, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { Eye, EyeOff } from 'lucide-react'
import type {
  EngclawStatus,
  LlmErrorCode,
  LlmHeader,
  LlmProviderStatus,
  LlmSource,
} from '@engclaw/ipc-contract'
import { AccountForm } from '@/components/account/account-form'
import { EngclawAiCardView } from '@/components/engclaw-ai-card'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import {
  AdvancedFields,
  ConnectionTestStatus,
  FormField,
  ProviderInput,
  type ConnectionStatus,
} from '@/components/ui/provider-form'

const PRESETS = [
  { name: 'OpenAI', baseUrl: 'https://api.openai.com/v1' },
  { name: 'Gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai' },
  { name: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1' },
  { name: 'Ollama', baseUrl: 'http://localhost:11434/v1' },
  { name: 'LM Studio', baseUrl: 'http://localhost:1234/v1' },
] as const

/** `Name: value` per line; returns the 1-based number of the first bad line otherwise. */
export function parseHeaderLines(text: string): { headers: LlmHeader[] } | { badLine: number } {
  const headers: LlmHeader[] = []
  const lines = text.split('\n')
  for (const [i, raw] of lines.entries()) {
    const line = raw.trim()
    if (line === '') continue
    const at = line.indexOf(':')
    if (at < 1) return { badLine: i + 1 }
    headers.push({ name: line.slice(0, at).trim(), value: line.slice(at + 1).trim() })
  }
  return { headers }
}

const hostOf = (url: string): string => {
  try {
    return new URL(url).host
  } catch {
    return url
  }
}

/** Saves what was entered, if anything; resolves false when it could not be saved. */
export type LlmProviderCommit = () => Promise<boolean>

/**
 * Configure, test and remove the OpenAI-compatible provider. Secrets are write-only from here.
 * With `commitRef` (onboarding) the host's own button saves, so the panel shows no Save button.
 */
export function LlmProviderPanel({
  commitRef,
}: { commitRef?: RefObject<LlmProviderCommit | null> } = {}) {
  const { t } = useTranslation()
  const [status, setStatus] = useState<LlmProviderStatus | null>(null)
  const [baseUrl, setBaseUrl] = useState('')
  const [model, setModel] = useState('')
  const [apiKey, setApiKey] = useState('')
  const [showKey, setShowKey] = useState(false)
  const [headersText, setHeadersText] = useState('')
  const [headersTouched, setHeadersTouched] = useState(false)
  const [models, setModels] = useState<string[]>([])
  const [conn, setConn] = useState<ConnectionStatus>('idle')
  const [detail, setDetail] = useState<string>()
  const [message, setMessage] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [missing, setMissing] = useState<'baseUrl' | 'model'>()
  const baseUrlRef = useRef<HTMLInputElement>(null)
  const modelRef = useRef<HTMLInputElement>(null)
  const listId = useId()
  const [account, setAccount] = useState<EngclawStatus | null>(null)
  const [source, setSource] = useState<LlmSource>('engclaw')
  const [showForm, setShowForm] = useState(false)

  useEffect(() => {
    void window.engclaw.llm.status().then((s) => {
      setStatus(s)
      setBaseUrl(s.baseUrl ?? '')
      setModel(s.model ?? '')
    })
    void window.engclaw.engclaw.status().then(setAccount)
    void window.engclaw.app.getSettings().then((s) => setSource(s.llmSource))
  }, [])

  const signedIn = account?.state === 'signed-in'
  /** Signed in with the switch on: the saved provider is kept but not shown or used. */
  const engclawOn = signedIn && source === 'engclaw'

  const refreshStatus = async (): Promise<void> => {
    setStatus(await window.engclaw.llm.status())
    notifyLlmChanged()
  }
  const toggleEngclaw = async (on: boolean): Promise<void> => {
    const next: LlmSource = on ? 'engclaw' : 'custom'
    setSource(next)
    await window.engclaw.app.updateSettings({ llmSource: next })
    await refreshStatus()
  }

  const errorText = (code: LlmErrorCode): string => t(`settings.llm.error.${code}`)

  const draft = ():
    { baseUrl: string; apiKey?: string; headers?: LlmHeader[] } | { error: string } => {
    const out: { baseUrl: string; apiKey?: string; headers?: LlmHeader[] } = { baseUrl }
    if (apiKey !== '') out.apiKey = apiKey
    if (headersTouched) {
      const parsed = parseHeaderLines(headersText)
      if ('badLine' in parsed)
        return { error: t('settings.llm.badHeader', { line: parsed.badLine }) }
      out.headers = parsed.headers
    }
    return out
  }

  const test = async (): Promise<void> => {
    const d = draft()
    setMessage(undefined)
    if ('error' in d) {
      setConn('failed')
      setDetail(d.error)
      return
    }
    setConn('testing')
    setDetail(undefined)
    const res = await window.engclaw.llm.test({ ...d, ...(model.trim() ? { model } : {}) })
    if (!res.ok) {
      setConn('failed')
      setDetail(errorText(res.code))
      return
    }
    setModels(res.models)
    setConn('ok')
    setDetail(
      res.modelFound === false
        ? t('settings.llm.modelMissing', { model: model.trim() })
        : t('settings.llm.modelCount', { count: res.models.length }),
    )
  }

  const save = async (): Promise<boolean> => {
    const d = draft()
    setMessage(undefined)
    if ('error' in d) {
      setConn('failed')
      setDetail(d.error)
      return false
    }
    setBusy(true)
    const res = await window.engclaw.llm.save({ ...d, model })
    setBusy(false)
    if (!res.ok) {
      setConn('failed')
      setDetail(errorText(res.code))
      return false
    }
    setStatus(res.status)
    notifyLlmChanged()
    setBaseUrl(res.status.baseUrl ?? '')
    setApiKey('')
    setHeadersText('')
    setHeadersTouched(false)
    setConn('idle')
    setMessage(t('settings.llm.saved'))
    return true
  }

  /** Nothing new entered passes; a half-filled form points at the missing field. */
  const commit: LlmProviderCommit = async () => {
    if (engclawOn) return true
    const url = baseUrl.trim()
    const id = model.trim()
    const changed =
      url !== (status?.baseUrl ?? '') ||
      id !== (status?.model ?? '') ||
      apiKey !== '' ||
      headersTouched
    if (!changed || (url === '' && id === '' && apiKey === '' && !headersTouched)) return true
    const empty = url === '' ? 'baseUrl' : id === '' ? 'model' : undefined
    setMissing(empty)
    if (empty) {
      ;(empty === 'baseUrl' ? baseUrlRef : modelRef).current?.focus()
      return false
    }
    return save()
  }
  if (commitRef) commitRef.current = commit
  const required = t('screens.onboarding.provider.required')

  const remove = async (): Promise<void> => {
    setStatus(await window.engclaw.llm.remove())
    notifyLlmChanged()
    setBaseUrl('')
    setModel('')
    setApiKey('')
    setHeadersText('')
    setHeadersTouched(false)
    setModels([])
    setConn('idle')
    setMessage(t('settings.llm.removed'))
  }

  const configured = status !== null && status.kind !== 'none'

  return (
    <div data-testid="llm-provider-panel" className="space-y-5">
      <p className="text-muted-foreground text-sm">{t('settings.llm.intro')}</p>
      {account && account.configured && (
        <EngclawAiCardView
          signedIn={signedIn}
          on={engclawOn}
          email={account.email}
          onToggle={(on) => void toggleEngclaw(on)}
          onSignIn={() => setShowForm(true)}
          form={
            showForm ? (
              <AccountForm
                status={account}
                onStatus={(s) => {
                  setAccount(s)
                  void refreshStatus()
                }}
                onSignedIn={() => setShowForm(false)}
              />
            ) : null
          }
        />
      )}
      {engclawOn ? (
        <p className="text-muted-foreground text-sm" data-testid="llm-custom-kept">
          {t('settings.llm.engclaw.kept')}
        </p>
      ) : (
        <div className="border-border bg-card space-y-4 rounded-xl border p-4 shadow-xs">
          <div>
            <h3 className="text-sm font-semibold">{t('settings.llm.advancedTitle')}</h3>
            <p className="text-muted-foreground text-xs">{t('settings.llm.advancedHint')}</p>
          </div>
          <p className="text-sm" aria-live="polite" data-testid="llm-active">
            {configured && status.model && status.baseUrl
              ? t('settings.llm.active', { model: status.model, host: hostOf(status.baseUrl) })
              : t('settings.llm.none')}
          </p>

          <div
            className="flex flex-wrap items-center gap-2"
            role="group"
            aria-label={t('settings.llm.presets')}
          >
            {PRESETS.map((p) => (
              <Button
                key={p.name}
                variant="outline"
                size="sm"
                onClick={() => setBaseUrl(p.baseUrl)}
              >
                {p.name}
              </Button>
            ))}
          </div>

          <FormField
            label={t('settings.llm.baseUrl')}
            hint={t('settings.llm.baseUrlHint')}
            error={missing === 'baseUrl' && baseUrl.trim() === '' ? required : undefined}
          >
            {(props) => (
              <ProviderInput
                {...props}
                ref={baseUrlRef}
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                // eslint-disable-next-line no-restricted-syntax -- example URL
                placeholder="https://api.openai.com/v1"
                spellCheck={false}
                autoComplete="off"
              />
            )}
          </FormField>

          <FormField
            label={t('settings.llm.apiKey')}
            hint={status?.hasApiKey ? t('settings.llm.apiKeySaved') : t('settings.llm.apiKeyHint')}
          >
            {(props) => (
              <div className="flex gap-2">
                <ProviderInput
                  {...props}
                  type={showKey ? 'text' : 'password'}
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  spellCheck={false}
                  autoComplete="off"
                />
                <Button
                  variant="outline"
                  size="icon"
                  aria-label={t('settings.llm.showKey')}
                  aria-pressed={showKey}
                  onClick={() => setShowKey(!showKey)}
                >
                  {showKey ? <EyeOff /> : <Eye />}
                </Button>
              </div>
            )}
          </FormField>

          <FormField
            label={t('settings.llm.model')}
            hint={t('settings.llm.modelHint')}
            error={missing === 'model' && model.trim() === '' ? required : undefined}
          >
            {(props) => (
              <>
                <ProviderInput
                  {...props}
                  ref={modelRef}
                  list={listId}
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  spellCheck={false}
                  autoComplete="off"
                />
                <datalist id={listId}>
                  {models.map((m) => (
                    <option key={m} value={m} />
                  ))}
                </datalist>
              </>
            )}
          </FormField>

          <AdvancedFields>
            <FormField
              label={t('settings.llm.extraHeaders')}
              hint={
                status && status.headerNames.length > 0
                  ? `${t('settings.llm.extraHeadersHint')} ${t('settings.llm.extraHeadersCurrent', { names: status.headerNames.join(', ') })}`
                  : t('settings.llm.extraHeadersHint')
              }
            >
              {(props) => (
                <Textarea
                  {...props}
                  value={headersText}
                  onChange={(e) => {
                    setHeadersText(e.target.value)
                    setHeadersTouched(true)
                  }}
                  rows={3}
                  spellCheck={false}
                  // eslint-disable-next-line no-restricted-syntax -- example header
                  placeholder="HTTP-Referer: https://example.com"
                />
              )}
            </FormField>
          </AdvancedFields>

          <ConnectionTestStatus status={conn} detail={detail} />
          {message && (
            <p role="status" className="text-sm">
              {message}
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => void test()} disabled={baseUrl.trim() === ''}>
              {t('settings.llm.test')}
            </Button>
            {!commitRef && (
              <Button
                onClick={() => void save()}
                disabled={busy || baseUrl.trim() === '' || model.trim() === ''}
              >
                {t('settings.llm.save')}
              </Button>
            )}
            {configured && (
              <Button variant="ghost" onClick={() => void remove()}>
                {t('settings.llm.remove')}
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
