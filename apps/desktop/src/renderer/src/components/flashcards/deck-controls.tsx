import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  BookmarkCheck,
  BookmarkPlus,
  Check,
  ChevronDown,
  Layers,
  ListPlus,
  Plus,
} from 'lucide-react'
import type { DeckSet } from '@engclaw/ipc-contract'
import { useDeckApi } from '@/components/flashcards/deck-api'
import { SetDialog } from '@/components/flashcards/sets'
import { useSetName } from '@/components/flashcards/use-set-name'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { loadLastSet, saveLastSet } from '@/lib/deck'
import { cn } from '@/lib/utils'

/** The sets for a picker, and the one used last ("Add to deck" puts cards there). */
function useTargetSet(): {
  sets: DeckSet[]
  target: DeckSet | null
  choose: (set: DeckSet) => void
  reload: () => void
} {
  const api = useDeckApi()
  const [sets, setSets] = useState<DeckSet[]>([])
  const [version, setVersion] = useState(0)
  const [target, setTarget] = useState<DeckSet | null>(null)
  useEffect(() => {
    let live = true
    api.sets().then(
      (value) => {
        if (!live) return
        setSets(value)
        setTarget(loadLastSet(localStorage, value))
      },
      () => undefined,
    )
    return () => {
      live = false
    }
  }, [api, version])
  const choose = useCallback((set: DeckSet) => {
    saveLastSet(localStorage, set.id)
    setTarget(set)
  }, [])
  return { sets, target, choose, reload: () => setVersion((v) => v + 1) }
}

/**
 * Add a single word to the flashcard deck, or take it out again. The word goes into the set used
 * last; the menu next to the button picks another set (or makes a new one) and remembers it.
 */
export function DeckToggle({ word }: { word: string }) {
  const { t } = useTranslation()
  const api = useDeckApi()
  const name = useSetName()
  const { sets, target, choose, reload } = useTargetSet()
  const [inDeck, setInDeck] = useState<boolean | null>(null)
  const [failed, setFailed] = useState(false)
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    let live = true
    setInDeck(null)
    api.has({ words: [word] }).then(
      (found) => live && setInDeck(found.includes(word)),
      () => live && setFailed(true),
    )
    return () => {
      live = false
    }
  }, [api, word])

  const add = async (set: DeckSet | null): Promise<void> => {
    try {
      await api.add({ words: [word], setId: set?.id })
      setInDeck(true)
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }
  const toggle = async (): Promise<void> => {
    if (!inDeck) return add(target)
    try {
      await api.remove({ word })
      setInDeck(false)
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }
  const pick = (set: DeckSet): void => {
    choose(set)
    void add(set)
  }

  return (
    <>
      <div className="flex">
        <Button
          variant="outline"
          size="sm"
          data-testid="deck-toggle"
          aria-pressed={inDeck === true}
          title={!inDeck && target ? t('dict.deck.addsTo', { set: name(target) }) : undefined}
          className={cn(!inDeck && 'rounded-e-none')}
          disabled={inDeck === null && !failed}
          onClick={() => void toggle()}
        >
          {inDeck ? <BookmarkCheck /> : <BookmarkPlus />}
          {inDeck ? t('dict.deck.remove') : t('dict.deck.add')}
        </Button>
        {!inDeck && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                className="rounded-s-none border-s-0 px-1.5"
                aria-label={t('dict.deck.pickSet')}
                data-testid="deck-set-picker"
                disabled={inDeck === null && !failed}
              >
                <ChevronDown />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>{t('dict.deck.pickSet')}</DropdownMenuLabel>
              {sets.map((s) => (
                <DropdownMenuItem key={s.id} onSelect={() => pick(s)}>
                  {s.id === target?.id ? <Check /> : <span className="size-4" />}
                  {name(s)}
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => setCreating(true)}>
                <Plus />
                {t('dict.deck.sets.new')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      {failed && (
        <span role="alert" className="text-destructive text-xs">
          {t('dict.deck.failed')}
        </span>
      )}
      <SetDialog
        open={creating}
        onOpenChange={setCreating}
        onSaved={(set) => {
          reload()
          pick(set)
        }}
      />
    </>
  )
}

/** Add a whole root family to the deck, or start a flashcard drill on it. */
export function RootDeckActions({
  rootId,
  onDrill,
}: {
  rootId: number
  onDrill?: (rootId: number) => void
}) {
  const { t } = useTranslation()
  const api = useDeckApi()
  const { target } = useTargetSet()
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => setNotice(null), [rootId])

  const addAll = useCallback(async (): Promise<void> => {
    try {
      const { added, skipped } = await api.add({ rootId, setId: target?.id })
      setNotice(t('dict.deck.addedRoot', { added, skipped }))
    } catch {
      setNotice(t('dict.deck.failed'))
    }
  }, [api, rootId, target, t])

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          size="sm"
          data-testid="deck-add-root"
          onClick={() => void addAll()}
        >
          <ListPlus />
          {t('dict.deck.addRoot')}
        </Button>
        {onDrill && (
          <Button
            variant="outline"
            size="sm"
            data-testid="deck-drill-root"
            onClick={() => onDrill(rootId)}
          >
            <Layers />
            {t('dict.deck.drill')}
          </Button>
        )}
      </div>
      {notice && (
        <p role="status" className="text-muted-foreground text-xs" data-testid="deck-root-notice">
          {notice}
        </p>
      )}
    </div>
  )
}
