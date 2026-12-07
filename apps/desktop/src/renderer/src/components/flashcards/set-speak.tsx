import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useTranslation } from 'react-i18next'
import { Mic } from 'lucide-react'
import type { DeckCard } from '@engclaw/ipc-contract'
import { useDeckApi } from '@/components/flashcards/deck-api'
import { splitSpeakable } from '@/components/flashcards/speak-run'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'

/** The speaking practice screen for a set (all cards for null), optionally from one card. */
export const speakPath = (setId: number | null, cardId?: number): string => {
  const q = new URLSearchParams()
  if (setId !== null) q.set('set', String(setId))
  if (cardId !== undefined) q.set('card', String(cardId))
  const query = q.toString()
  return `/flashcards/speak${query ? `?${query}` : ''}`
}

/** The Flashcards page on a set's (or all cards') Speak tab. */
export const speakListPath = (setId: number | null): string =>
  setId === null ? '/flashcards?tab=speak' : `/flashcards?set=${setId}&tab=speak`

/**
 * The Speak tab (ENGC-277): the cards that can be said and checked, and the way into the speaking
 * practice screen, from the first card or from any card.
 */
export function SetSpeak({ setId, version }: { setId: number | null; version: number }) {
  const { t } = useTranslation()
  const api = useDeckApi()
  const [cards, setCards] = useState<DeckCard[] | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let live = true
    setFailed(false)
    api.cards(setId === null ? undefined : { setId }).then(
      (value) => live && setCards(value),
      () => live && setFailed(true),
    )
    return () => {
      live = false
    }
  }, [api, setId, version])

  if (failed)
    return (
      <p role="alert" className="text-destructive p-4 text-sm">
        {t('dict.deck.failed')}
      </p>
    )
  if (!cards)
    return (
      <p role="status" className="text-muted-foreground p-4 text-sm">
        {t('dict.loading')}
      </p>
    )
  const { cards: speakable, skipped } = splitSpeakable(cards)
  if (speakable.length === 0)
    return (
      <p className="text-muted-foreground p-4 text-sm" data-testid="set-speak-unavailable">
        {cards.length === 0 ? t('dict.deck.sets.empty') : t('dict.deck.speak.unavailable')}
      </p>
    )
  return (
    <div className="space-y-3 p-4" data-testid="set-speak">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-muted-foreground text-sm" data-testid="set-speak-summary">
          {t('dict.deck.speak.count', { count: speakable.length })}
        </p>
        <Button asChild size="sm">
          <Link to={speakPath(setId)} data-testid="set-speak-start">
            <Mic />
            {t('dict.deck.speak.start')}
          </Link>
        </Button>
      </div>
      {skipped > 0 && (
        <p className="text-muted-foreground text-xs" data-testid="set-speak-skipped">
          {t('dict.deck.speak.skipped', { count: skipped })}
        </p>
      )}
      <ol className="divide-y rounded-md border" data-testid="set-speak-list">
        {speakable.map((c, i) => (
          <li key={c.id}>
            <Link
              to={speakPath(setId, c.id)}
              className="hover:bg-muted/50 focus-visible:ring-ring flex items-center gap-3 px-3 py-2 outline-none focus-visible:ring-2"
              data-testid="set-speak-card"
            >
              <span className="text-muted-foreground w-6 text-end text-xs tabular-nums">
                {i + 1}
              </span>
              <span lang={c.language} className="min-w-0 flex-1 font-medium wrap-break-word">
                {c.text}
              </span>
              {c.kind !== 'word' && (
                <Badge variant="outline">{t(`dict.deck.kind.${c.kind}`)}</Badge>
              )}
            </Link>
          </li>
        ))}
      </ol>
    </div>
  )
}
