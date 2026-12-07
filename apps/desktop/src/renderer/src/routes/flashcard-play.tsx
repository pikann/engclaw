import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router'
import { useTranslation } from 'react-i18next'
import type { DeckCard, DeckGameEntry, DeckSet } from '@engclaw/ipc-contract'
import { englishIpa } from '@/components/flashcards/card-dialog'
import { playable, playPath } from '@/components/flashcards/set-play'
import { useSetName } from '@/components/flashcards/use-set-name'
import { ChapterResultCard } from '@/components/game-result-card'
import { Button } from '@/components/ui/button'
import { PronunciationGame, type GameTarget } from '@/routes/game-chapter'

interface Loaded {
  set: DeckSet
  cards: DeckCard[]
  card: DeckCard
  best: DeckGameEntry | null
  ipa: string
}

const toId = (raw: string | undefined): number => {
  const n = Number(raw)
  return Number.isInteger(n) && n > 0 ? n : 0
}

/**
 * One card of a flashcard set in the pronunciation game (ENGC-275): the main game's run screen,
 * with the card as its target and the set's own progress.
 */
export function FlashcardPlayPage() {
  const params = useParams()
  const setId = toId(params['setId'])
  const cardId = toId(params['cardId'])
  const { t } = useTranslation()
  const setName = useSetName()
  const [data, setData] = useState<Loaded | 'missing' | null>(null)

  useEffect(() => {
    let live = true
    setData(null)
    const deck = window.engclaw.deck
    void (async () => {
      try {
        const [sets, cards, progress] = await Promise.all([
          deck.sets(),
          setId ? deck.cards({ setId }) : Promise.resolve([]),
          setId ? deck.gameProgress({ setId }) : Promise.resolve([]),
        ])
        const set = sets.find((s) => s.id === setId)
        const card = cards.find((c) => c.id === cardId)
        if (!set || !card) return live && setData('missing')
        // IPA from the card, else made now; the screen shows it either way.
        const ipa = card.ipa ?? (playable(card) ? ((await englishIpa(card.text)) ?? '') : '')
        if (live)
          setData({
            set,
            cards,
            card,
            best: progress.find((p) => p.cardId === cardId) ?? null,
            ipa,
          })
      } catch {
        if (live) setData('missing')
      }
    })()
    return () => {
      live = false
    }
  }, [setId, cardId])

  const back = `/flashcards?set=${setId}&tab=play`
  const target = useMemo<GameTarget | null>(
    () =>
      data && data !== 'missing'
        ? {
            key: `set-${setId}-card-${data.card.id}`,
            text: data.card.text,
            type: data.card.kind,
            ipa: data.ipa,
            meaning: data.card.meaning ?? '',
            examples: data.card.examples.map((e) => e.text),
          }
        : null,
    [data, setId],
  )

  if (data === null) return <p role="status">{t('dict.loading')}</p>
  if (data === 'missing' || !playable(data.card) || !target)
    return (
      <section className="mx-auto max-w-2xl space-y-3 p-6" data-testid="set-play-missing">
        <p>
          {data !== 'missing' && !playable(data.card)
            ? t('dict.deck.play.unavailable')
            : t('dict.deck.play.missing')}
        </p>
        <Button asChild variant="outline">
          <Link to={back}>{t('dict.deck.play.back')}</Link>
        </Button>
      </section>
    )

  const order = data.cards.filter(playable)
  const index = order.findIndex((c) => c.id === data.card.id)
  const next = order[index + 1]
  const name = setName(data.set)
  return (
    <PronunciationGame
      key={target.key}
      target={target}
      title={t('dict.deck.play.title', { set: name, n: index + 1, total: order.length })}
      leaveTo={back}
      best={data.best}
      setId={setId}
      record={(result) =>
        window.engclaw.deck.recordGame({ setId, cardId: data.card.id, ...result })
      }
      nextTexts={async () => (next ? [next.text, ...next.examples.map((e) => e.text)] : null)}
      renderResult={(r) => (
        <ChapterResultCard
          order={index + 1}
          hasNext={!!next}
          nextTo={next ? playPath(setId, next.id) : null}
          title={t('dict.deck.play.complete')}
          backTo={back}
          backLabel={t('dict.deck.play.back')}
          nextLabel={t('dict.deck.play.next')}
          noNextHint={t('dict.deck.play.last')}
          run={r.run}
          previous={r.previous}
          newBest={r.newBest}
          onReplay={r.onReplay}
        />
      )}
    />
  )
}
