import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BookmarkPlus } from 'lucide-react'
import {
  DECK_TEXT_MAX,
  type DeckCard,
  type DeckCardKind,
  type DeckExample,
  type DeckSet,
} from '@engclaw/ipc-contract'
import { CardExamples } from '@/components/flashcards/card-examples'
import { useDeckApi } from '@/components/flashcards/deck-api'
import { useSetName } from '@/components/flashcards/use-set-name'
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { loadLastSet, normalizeCardText, saveLastSet, suggestKind } from '@/lib/deck'
import { useLearningLanguage } from '@/lib/learning-language'

/** What another screen already knows about a card it offers to save. */
export interface CardDraft {
  text: string
  kind?: DeckCardKind
  meaning?: string | null
  note?: string | null
  ipa?: string | null
  examples?: DeckExample[]
  /** The learning language when omitted. */
  language?: string
}

const KINDS: DeckCardKind[] = ['word', 'phrase', 'idiom']

/** IPA from espeak for English text, or null when it is not available. */
/** IPA for English text with espeak; null when it cannot be made. */
export async function englishIpa(text: string): Promise<string | null> {
  try {
    const res = await window.engclaw.inference.phonemize({ text, language: 'en' })
    if (!res.ok) return null
    const ipa = res.value.words.map((w) => w.phones.join('')).join(' ')
    return ipa || null
  } catch {
    return null
  }
}

/**
 * Create a card (from a draft, into a set) or edit one (`card`). A card that already exists with the
 * same text, kind and language is offered for the chosen set instead of being made twice.
 */
export function CardDialog({
  open,
  onOpenChange,
  draft,
  card,
  setId,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  draft?: CardDraft
  card?: DeckCard
  /** The set a new card goes into; the set used last when omitted. */
  setId?: number
  onSaved?: (card: DeckCard) => void
}) {
  const { t } = useTranslation()
  const api = useDeckApi()
  const learning = useLearningLanguage()
  const name = useSetName()
  const [text, setText] = useState('')
  const [kind, setKind] = useState<DeckCardKind>('word')
  const [kindTouched, setKindTouched] = useState(false)
  const [meaning, setMeaning] = useState('')
  const [note, setNote] = useState('')
  const [sets, setSets] = useState<DeckSet[]>([])
  const [target, setTarget] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [duplicate, setDuplicate] = useState<DeckCard | null>(null)
  /** The card as its examples, saved one by one, leave it. */
  const [current, setCurrent] = useState<DeckCard | null>(null)

  useEffect(() => {
    if (!open) return
    const from = card ?? draft
    setText(from?.text ?? '')
    setKind(from?.kind ?? suggestKind(from?.text ?? ''))
    setKindTouched(!!from?.kind)
    setMeaning(from?.meaning ?? '')
    setNote(from?.note ?? '')
    setProblem(null)
    setDuplicate(null)
    setCurrent(card ?? null)
    if (card) return
    let live = true
    api.sets().then(
      (value) => {
        if (!live) return
        setSets(value)
        setTarget(setId ?? loadLastSet(localStorage, value)?.id ?? null)
      },
      () => live && setProblem(t('dict.deck.failed')),
    )
    return () => {
      live = false
    }
  }, [open, card, draft, setId, api, t])

  const language = card?.language ?? draft?.language ?? learning
  const normalized = normalizeCardText(text)
  const tooLong = normalized.length > DECK_TEXT_MAX
  const chosen = sets.find((s) => s.id === target)

  const done = (saved: DeckCard): void => {
    onSaved?.(saved)
    onOpenChange(false)
  }

  const save = async (): Promise<void> => {
    if (!normalized || tooLong) return
    setBusy(true)
    setProblem(null)
    try {
      if (card) {
        done(await api.updateCard({ id: card.id, text: normalized, kind, meaning, note }))
        return
      }
      if (target === null) return
      const existing = await api.findCard({ text: normalized, kind, language })
      if (existing) {
        if (existing.setIds.includes(target)) setProblem(t('dict.deck.cardForm.alreadyInSet'))
        else setDuplicate(existing)
        return
      }
      const ipa = draft?.ipa ?? (language === 'en' ? await englishIpa(normalized) : null)
      saveLastSet(localStorage, target)
      const res = await api.addCard({
        text: normalized,
        kind,
        language,
        meaning,
        note,
        ipa,
        examples: draft?.examples,
        setId: target,
      })
      done(res.card)
    } catch {
      setProblem(t('dict.deck.failed'))
    } finally {
      setBusy(false)
    }
  }

  const addExisting = async (): Promise<void> => {
    if (!duplicate || target === null) return
    try {
      await api.copyCards({ ids: [duplicate.id], setId: target })
      saveLastSet(localStorage, target)
      done({ ...duplicate, setIds: [...duplicate.setIds, target] })
    } catch {
      setProblem(t('dict.deck.failed'))
    }
  }

  const inSets = duplicate
    ? sets
        .filter((s) => duplicate.setIds.includes(s.id))
        .map(name)
        .join(', ')
    : ''

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[calc(100vh-1.5rem)] max-w-[min(30rem,calc(100vw-1.5rem))] overflow-y-auto"
        data-testid="deck-card-dialog"
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            void save()
          }}
        >
          <DialogTitle>
            {card ? t('dict.deck.cardForm.editTitle') : t('dict.deck.cardForm.newTitle')}
          </DialogTitle>
          <DialogDescription className="sr-only">{t('dict.deck.cardForm.hint')}</DialogDescription>
          <div className="space-y-1.5">
            <Label htmlFor="deck-card-text">{t('dict.deck.cardForm.text')}</Label>
            <Input
              id="deck-card-text"
              data-testid="deck-card-text"
              lang={language}
              value={text}
              aria-invalid={tooLong || undefined}
              aria-describedby={tooLong ? 'deck-card-text-error' : undefined}
              onChange={(e) => {
                setText(e.target.value)
                setDuplicate(null)
                if (!kindTouched) setKind(suggestKind(e.target.value))
              }}
            />
            {tooLong && (
              <p id="deck-card-text-error" role="alert" className="text-destructive text-xs">
                {t('dict.deck.cardForm.tooLong', { max: DECK_TEXT_MAX })}
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="deck-card-kind">{t('dict.deck.cardForm.kind')}</Label>
              <Select
                value={kind}
                onValueChange={(v) => {
                  setKind(v as DeckCardKind)
                  setKindTouched(true)
                  setDuplicate(null)
                }}
              >
                <SelectTrigger id="deck-card-kind" className="w-36" data-testid="deck-card-kind">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {KINDS.map((k) => (
                    <SelectItem key={k} value={k}>
                      {t(`dict.deck.kind.${k}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {!card && (
              <div className="min-w-40 flex-1 space-y-1.5">
                <Label htmlFor="deck-card-set">{t('dict.deck.cardForm.set')}</Label>
                <Select
                  value={target === null ? undefined : String(target)}
                  onValueChange={(v) => {
                    setTarget(Number(v))
                    setDuplicate(null)
                  }}
                >
                  <SelectTrigger id="deck-card-set" className="w-full" data-testid="deck-card-set">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {sets.map((s) => (
                      <SelectItem key={s.id} value={String(s.id)}>
                        {name(s)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="deck-card-meaning">{t('dict.deck.cardForm.meaning')}</Label>
            <Textarea
              id="deck-card-meaning"
              data-testid="deck-card-meaning"
              value={meaning}
              maxLength={1000}
              rows={2}
              onChange={(e) => setMeaning(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="deck-card-note">{t('dict.deck.cardForm.note')}</Label>
            <Textarea
              id="deck-card-note"
              value={note}
              maxLength={1000}
              rows={2}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
          {current && (
            <CardExamples
              card={current}
              editable
              onChange={(updated) => {
                setCurrent(updated)
                onSaved?.(updated)
              }}
            />
          )}
          {duplicate && chosen && (
            <div
              role="status"
              className="bg-primary-soft space-y-2 rounded-md p-3 text-sm"
              data-testid="deck-card-duplicate"
            >
              <p>
                {t('dict.deck.cardForm.duplicate', {
                  text: duplicate.text,
                  sets: inSets,
                  set: name(chosen),
                })}
              </p>
              <Button
                type="button"
                size="sm"
                data-testid="deck-card-add-existing"
                onClick={() => void addExisting()}
              >
                {t('dict.deck.cardForm.addExisting', { set: name(chosen) })}
              </Button>
            </div>
          )}
          {problem && (
            <p role="alert" className="text-destructive text-sm" data-testid="deck-card-problem">
              {problem}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t('dict.deck.sets.cancel')}
            </Button>
            <Button
              type="submit"
              disabled={!normalized || tooLong || busy || (!card && target === null)}
              data-testid="deck-card-save"
            >
              {card ? t('dict.deck.sets.save') : t('dict.deck.cardForm.add')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** "Add to flashcards" for something another screen shows: opens the card form, prefilled. */
export function AddCardButton({
  draft,
  size = 'xs',
  variant = 'outline',
}: {
  draft: CardDraft
  size?: 'xs' | 'sm'
  variant?: 'outline' | 'ghost'
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [saved, setSaved] = useState(false)
  useEffect(() => setSaved(false), [draft.text])
  return (
    <>
      <Button
        type="button"
        size={size}
        variant={variant}
        data-testid="add-card"
        aria-pressed={saved || undefined}
        onClick={() => setOpen(true)}
      >
        <BookmarkPlus />
        {saved ? t('dict.deck.cardForm.added') : t('dict.deck.cardForm.addToFlashcards')}
      </Button>
      <CardDialog open={open} onOpenChange={setOpen} draft={draft} onSaved={() => setSaved(true)} />
    </>
  )
}
