import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { useTranslation } from 'react-i18next'
import { Loader2, Sparkles } from 'lucide-react'
import {
  DECK_AI_SET_MAX,
  DECK_AI_SET_SIZES,
  type DeckCardKind,
  type DeckSet,
  type DeckSetGenerateErrorCode,
  type DeckSetItem,
  type DeckSetLevel,
} from '@engclaw/ipc-contract'
import { useDeckApi } from '@/components/flashcards/deck-api'
import { Badge } from '@/components/ui/badge'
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
import { Textarea } from '@/components/ui/textarea'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { useLearningLanguage } from '@/lib/learning-language'

const LEVELS: DeckSetLevel[] = ['beginner', 'intermediate', 'advanced']
const KINDS: DeckCardKind[] = ['word', 'phrase', 'idiom']
/** How many more "Make more" asks for at a time. */
const MORE = 10

type Failure = Exclude<DeckSetGenerateErrorCode, 'CANCELLED'> | 'SAVE'
const ERRORS: Record<Failure, string> = {
  NO_PROVIDER: 'dict.deck.aiSet.noProvider',
  UNAUTHORIZED: 'translation.unauthorized',
  RATE_LIMIT: 'translation.rateLimit',
  QUOTA: 'translator.error.quotaBody',
  TIMEOUT: 'translation.timeout',
  CUT_OFF: 'dict.deck.aiSet.cutOff',
  FAILED: 'translator.error.failedBody',
  BAD_OUTPUT: 'dict.deck.aiSet.badOutput',
  REFUSED: 'dict.deck.aiSet.refused',
  SAVE: 'dict.deck.failed',
}
const SETTINGS: Failure[] = ['NO_PROVIDER', 'UNAUTHORIZED', 'QUOTA']

interface Suggestion extends DeckSetItem {
  chosen: boolean
}

let requests = 0

/**
 * "New set with AI" (ENGC-274): describe a topic, get cards for it, pick the ones to keep. Nothing
 * is saved until "Create set"; cards the deck already has join the set rather than being copied.
 */
export function AiSetDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated: (set: DeckSet) => void
}) {
  const { t } = useTranslation()
  const api = useDeckApi()
  const learning = useLearningLanguage()
  const [topic, setTopic] = useState('')
  const [level, setLevel] = useState<DeckSetLevel>('intermediate')
  const [size, setSize] = useState<number>(DECK_AI_SET_SIZES[0])
  const [kinds, setKinds] = useState<DeckCardKind[]>(KINDS)
  const [items, setItems] = useState<Suggestion[] | null>(null)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [writing, setWriting] = useState<string | null>(null)
  const [error, setError] = useState<Failure | null>(null)
  const [saving, setSaving] = useState(false)
  const writingRef = useRef<string | null>(null)
  writingRef.current = writing

  useEffect(() => {
    if (!open) return
    setTopic('')
    setLevel('intermediate')
    setSize(DECK_AI_SET_SIZES[0])
    setKinds(KINDS)
    setItems(null)
    setName('')
    setDescription('')
    setError(null)
    setSaving(false)
  }, [open])

  const stop = (): void => {
    if (writingRef.current) void api.cancelGenerateSet(writingRef.current)
    setWriting(null)
  }
  // Closing the dialog stops what is being written.
  useEffect(() => {
    if (!open && writingRef.current) stop()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on close
  }, [open])

  const write = async (count: number): Promise<void> => {
    const requestId = `set-${++requests}`
    setError(null)
    setWriting(requestId)
    try {
      const result = await api.generateSet({
        requestId,
        topic,
        level,
        count,
        kinds,
        ...(items ? { avoid: items.map((i) => i.text) } : {}),
      })
      if (writingRef.current !== requestId) return
      if (!result.ok) {
        if (result.code !== 'CANCELLED') setError(result.code)
        return
      }
      const fresh = result.items.map((i) => ({ ...i, chosen: true }))
      if (items) setItems([...items, ...fresh].slice(0, DECK_AI_SET_MAX))
      else {
        setItems(fresh)
        setName(result.name || topic.slice(0, 100))
        setDescription(result.description)
      }
    } catch {
      if (writingRef.current === requestId) setError('FAILED')
    } finally {
      setWriting((w) => (w === requestId ? null : w))
    }
  }

  const chosen = items?.filter((i) => i.chosen) ?? []
  const create = async (): Promise<void> => {
    if (!name.trim() || chosen.length === 0) return
    setSaving(true)
    setError(null)
    try {
      const { set } = await api.createSetFromItems({
        name,
        description,
        items: chosen.map((it) => ({
          text: it.text,
          kind: it.kind,
          meaning: it.meaning,
          example: it.example,
          exampleTranslation: it.exampleTranslation,
        })),
      })
      onCreated(set)
      onOpenChange(false)
    } catch {
      setError('SAVE')
    } finally {
      setSaving(false)
    }
  }

  const update = (index: number, patch: Partial<Suggestion>): void =>
    setItems((list) => list && list.map((it, i) => (i === index ? { ...it, ...patch } : it)))

  const errorLine = error && (
    <p role="alert" className="text-destructive flex flex-wrap items-center gap-2 text-sm">
      {t(ERRORS[error])}
      {SETTINGS.includes(error) && (
        <Link className="text-primary underline" to="/settings?tab=agent">
          {t('translation.configure')}
        </Link>
      )}
    </p>
  )
  const writingLine = writing && (
    <div className="flex flex-wrap items-center gap-2">
      <span role="status" className="text-muted-foreground flex items-center gap-1 text-sm">
        <Loader2 aria-hidden className="size-4 animate-spin" />
        {t('dict.deck.aiSet.writing')}
      </span>
      <Button type="button" size="xs" variant="outline" data-testid="ai-set-cancel" onClick={stop}>
        {t('dict.deck.sets.cancel')}
      </Button>
    </div>
  )

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[calc(100vh-1.5rem)] max-w-[min(36rem,calc(100vw-1.5rem))] overflow-y-auto"
        data-testid="ai-set-dialog"
      >
        <DialogTitle>{t('dict.deck.aiSet.title')}</DialogTitle>
        <DialogDescription>{t('dict.deck.aiSet.hint')}</DialogDescription>
        {items === null ? (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault()
              if (topic.trim() && kinds.length && !writing) void write(size)
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="ai-set-topic">{t('dict.deck.aiSet.topic')}</Label>
              <Textarea
                id="ai-set-topic"
                data-testid="ai-set-topic"
                value={topic}
                maxLength={500}
                rows={3}
                autoFocus
                placeholder={t('dict.deck.aiSet.topicPlaceholder')}
                disabled={!!writing}
                onChange={(e) => setTopic(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <p id="ai-set-level" className="text-sm font-medium">
                {t('dict.deck.aiSet.level')}
              </p>
              <ToggleGroup
                type="single"
                variant="outline"
                size="sm"
                value={level}
                aria-labelledby="ai-set-level"
                disabled={!!writing}
                onValueChange={(v) => v && setLevel(v as DeckSetLevel)}
              >
                {LEVELS.map((l) => (
                  <ToggleGroupItem key={l} value={l} data-testid={`ai-set-level-${l}`}>
                    {t(`dict.deck.aiSet.levels.${l}`)}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </div>
            <div className="space-y-1.5">
              <p id="ai-set-size" className="text-sm font-medium">
                {t('dict.deck.aiSet.size')}
              </p>
              <ToggleGroup
                type="single"
                variant="outline"
                size="sm"
                value={String(size)}
                aria-labelledby="ai-set-size"
                disabled={!!writing}
                onValueChange={(v) => v && setSize(Number(v))}
              >
                {DECK_AI_SET_SIZES.map((n) => (
                  <ToggleGroupItem key={n} value={String(n)} data-testid={`ai-set-size-${n}`}>
                    {t('dict.deck.sets.cardCount', { count: n })}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </div>
            <fieldset className="space-y-1.5" disabled={!!writing}>
              <legend className="text-sm font-medium">{t('dict.deck.aiSet.mix')}</legend>
              <div className="flex flex-wrap gap-4">
                {KINDS.map((k) => (
                  <label key={k} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="accent-primary size-4"
                      data-testid={`ai-set-kind-${k}`}
                      checked={kinds.includes(k)}
                      onChange={(e) =>
                        setKinds((list) =>
                          e.target.checked
                            ? KINDS.filter((x) => x === k || list.includes(x))
                            : list.filter((x) => x !== k),
                        )
                      }
                    />
                    {t(`dict.deck.kind.${k}`)}
                  </label>
                ))}
              </div>
            </fieldset>
            {writingLine}
            {errorLine}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                {t('dict.deck.sets.cancel')}
              </Button>
              <Button
                type="submit"
                disabled={!topic.trim() || kinds.length === 0 || !!writing}
                data-testid="ai-set-write"
              >
                <Sparkles />
                {t('dict.deck.aiSet.write')}
              </Button>
            </DialogFooter>
          </form>
        ) : (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault()
              void create()
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="ai-set-name">{t('dict.deck.sets.name')}</Label>
              <Input
                id="ai-set-name"
                data-testid="ai-set-name"
                value={name}
                maxLength={100}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ai-set-description">{t('dict.deck.sets.description')}</Label>
              <Textarea
                id="ai-set-description"
                value={description}
                maxLength={500}
                rows={2}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-muted-foreground text-sm" data-testid="ai-set-chosen">
                {t('dict.deck.aiSet.chosen', { count: chosen.length, total: items.length })}
              </p>
              {!writing && items.length < DECK_AI_SET_MAX && (
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  data-testid="ai-set-more"
                  onClick={() => void write(Math.min(MORE, DECK_AI_SET_MAX - items.length))}
                >
                  <Sparkles />
                  {t('dict.deck.aiSet.more')}
                </Button>
              )}
            </div>
            <ul className="divide-y rounded-md border" data-testid="ai-set-items">
              {items.map((it, i) => (
                <li key={`${it.kind}-${it.text}`} className="flex items-start gap-3 px-3 py-2">
                  <input
                    type="checkbox"
                    className="accent-primary mt-1 size-4 shrink-0"
                    aria-label={it.text}
                    checked={it.chosen}
                    onChange={(e) => update(i, { chosen: e.target.checked })}
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="flex flex-wrap items-center gap-2">
                      <span lang={learning} className="font-medium wrap-break-word">
                        {it.text}
                      </span>
                      {it.kind !== 'word' && (
                        <Badge variant="outline">{t(`dict.deck.kind.${it.kind}`)}</Badge>
                      )}
                    </p>
                    <Input
                      aria-label={t('dict.deck.aiSet.meaningOf', { text: it.text })}
                      className="h-8 text-sm"
                      value={it.meaning}
                      maxLength={500}
                      onChange={(e) => update(i, { meaning: e.target.value })}
                      onBlur={(e) => !e.target.value.trim() && update(i, { chosen: false })}
                    />
                    {it.example && (
                      <p lang={learning} className="text-muted-foreground text-xs italic">
                        {it.example}
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
            {writingLine}
            {errorLine}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                {t('dict.deck.sets.cancel')}
              </Button>
              <Button
                type="submit"
                disabled={
                  !name.trim() ||
                  chosen.length === 0 ||
                  chosen.some((c) => !c.meaning.trim()) ||
                  saving ||
                  !!writing
                }
                data-testid="ai-set-create"
              >
                {t('dict.deck.aiSet.create', { count: chosen.length })}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
