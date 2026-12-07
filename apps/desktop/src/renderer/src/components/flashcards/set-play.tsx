import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useTranslation } from 'react-i18next'
import { Gamepad2 } from 'lucide-react'
import type { DeckCard, DeckGameEntry } from '@engclaw/ipc-contract'
import { useDeckApi } from '@/components/flashcards/deck-api'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { StarRating } from '@/components/ui/game'

/** Cards the pronunciation game can play: English only for now, as in the main game. */
export const playable = (card: Pick<DeckCard, 'language'>): boolean => card.language === 'en'

/** The play path of a card in a set. */
export const playPath = (setId: number, cardId: number): string =>
  `/flashcards/${setId}/play/${cardId}`

/**
 * A set's Play tab (ENGC-275): its cards in order, each with the stars won in the pronunciation
 * game, and a way into the first one not yet passed.
 */
export function SetPlay({ setId, version }: { setId: number; version: number }) {
  const { t } = useTranslation()
  const api = useDeckApi()
  const [data, setData] = useState<{ cards: DeckCard[]; progress: DeckGameEntry[] } | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let live = true
    setFailed(false)
    Promise.all([api.cards({ setId }), api.gameProgress({ setId })]).then(
      ([cards, progress]) => live && setData({ cards, progress }),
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
  if (!data)
    return (
      <p role="status" className="text-muted-foreground p-4 text-sm">
        {t('dict.loading')}
      </p>
    )
  const cards = data.cards.filter(playable)
  if (cards.length === 0)
    return (
      <p className="text-muted-foreground p-4 text-sm" data-testid="set-play-unavailable">
        {data.cards.length === 0 ? t('dict.deck.sets.empty') : t('dict.deck.play.unavailable')}
      </p>
    )
  const stars = new Map(data.progress.map((p) => [p.cardId, p.stars]))
  const next = cards.find((c) => !stars.has(c.id)) ?? cards[0]!
  const passed = cards.filter((c) => stars.has(c.id)).length
  return (
    <div className="space-y-3 p-4" data-testid="set-play">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-muted-foreground text-sm" data-testid="set-play-summary">
          {t('dict.deck.play.summary', { passed, total: cards.length })}
        </p>
        <Button asChild size="sm">
          <Link to={playPath(setId, next.id)} data-testid="set-play-start">
            <Gamepad2 />
            {passed === 0 ? t('dict.deck.play.start') : t('dict.deck.play.continue')}
          </Link>
        </Button>
      </div>
      {cards.length < data.cards.length && (
        <p className="text-muted-foreground text-xs">{t('dict.deck.play.someUnavailable')}</p>
      )}
      <ol className="divide-y rounded-md border" data-testid="set-play-list">
        {cards.map((c, i) => {
          const won = stars.get(c.id)
          return (
            <li key={c.id}>
              <Link
                to={playPath(setId, c.id)}
                className="hover:bg-muted/50 focus-visible:ring-ring flex items-center gap-3 px-3 py-2 outline-none focus-visible:ring-2"
                data-testid="set-play-card"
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
                {won ? (
                  <StarRating stars={won} size="sm" />
                ) : (
                  <span className="text-muted-foreground text-xs">
                    {t('dict.deck.play.notYet')}
                  </span>
                )}
              </Link>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
