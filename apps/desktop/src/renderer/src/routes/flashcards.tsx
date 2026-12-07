import { useCallback } from 'react'
import { useSearchParams } from 'react-router'
import { Flashcards, type FlashcardsTab } from '@/components/flashcards/flashcards'
import { useLearningLanguage } from '@/lib/learning-language'

const toId = (raw: string | null): number | null => {
  const n = raw === null ? NaN : Number(raw)
  return Number.isInteger(n) && n >= 0 ? n : null
}

/**
 * Flashcards (ENGC-270/271): its own page, outside the Dictionary. `?set=<id>` opens one set (all
 * cards otherwise), `&tab=play` its game and `&tab=speak` its speaking practice. `?drill=<rootId>` drills the words of one English root; root drills only exist
 * for English, so other learners get an explanation.
 */
export function FlashcardsPage() {
  const language = useLearningLanguage()
  const [params, setParams] = useSearchParams()
  const drillRootId = toId(params.get('drill'))
  const setId = toId(params.get('set'))
  // Coming back from a set's game or speaking practice opens that tab.
  const tab = params.get('tab')
  const initialTab: FlashcardsTab =
    setId !== null && tab === 'play' ? 'play' : tab === 'speak' ? 'speak' : 'review'
  const update = useCallback(
    (next: Record<string, string | null>) =>
      setParams(
        (prev) => {
          const q = new URLSearchParams(prev)
          for (const [k, v] of Object.entries(next)) {
            if (v === null) q.delete(k)
            else q.set(k, v)
          }
          return q
        },
        { replace: true },
      ),
    [setParams],
  )
  const englishDrill = language === 'en' ? drillRootId : null
  const changeSet = useCallback(
    (id: number | null) => update({ set: id === null ? null : String(id) }),
    [update],
  )
  return (
    <div className="flex h-full flex-col" data-testid="flashcards-page">
      <Flashcards
        setId={englishDrill === null ? setId : null}
        onSetChange={changeSet}
        drillRootId={englishDrill}
        rootDrillUnavailable={language !== 'en' && drillRootId !== null}
        onDrillExit={() => update({ drill: null })}
        initialTab={initialTab}
      />
    </div>
  )
}
