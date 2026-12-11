import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Copy, FileUp, FolderInput, Layers, Pencil, Plus, Sparkles, Trash2 } from 'lucide-react'
import type { DeckCard, DeckSet } from '@engclaw/ipc-contract'
import { CardDialog } from '@/components/flashcards/card-dialog'
import { useDeckApi } from '@/components/flashcards/deck-api'
import { useSetName } from '@/components/flashcards/use-set-name'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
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
import { filterCards, percent, setMastery, type KindFilter } from '@/lib/deck'
import { cn } from '@/lib/utils'

/** Left column: "All cards", then every set with its counts, and a button for a new set. */
export function SetList({
  sets,
  totalCards,
  selected,
  onSelect,
  onCreate,
  onCreateWithAi,
  onImport,
}: {
  sets: DeckSet[]
  totalCards: number
  /** null for "All cards". */
  selected: number | null
  onSelect: (id: number | null) => void
  onCreate: () => void
  /** "New set with AI"; left out where there is no AI. */
  onCreateWithAi?: () => void
  /** "Import set": a CSV file a friend shared (ENGC-279). */
  onImport?: () => void
}) {
  const { t } = useTranslation()
  const name = useSetName()
  const item = (
    key: string,
    active: boolean,
    onClick: () => void,
    title: string,
    detail: string,
    due: number,
  ) => (
    <li key={key}>
      <button
        type="button"
        aria-current={active ? 'true' : undefined}
        data-testid={`deck-set-${key}`}
        onClick={onClick}
        className={cn(
          'focus-visible:ring-ring/50 flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-start text-sm outline-none focus-visible:ring-[3px]',
          active ? 'bg-primary-soft' : 'hover:bg-muted',
        )}
      >
        <span className="min-w-0 flex-1">
          <span className="block font-medium wrap-break-word">{title}</span>
          <span className="text-muted-foreground block text-xs">{detail}</span>
        </span>
        {due > 0 && (
          <Badge variant="secondary" className="shrink-0 tabular-nums">
            {t('dict.deck.dueCount', { count: due })}
          </Badge>
        )}
      </button>
    </li>
  )
  const allDue = sets.length ? Math.max(...sets.map((s) => s.due)) : 0
  return (
    <div className="space-y-3" data-testid="deck-sets">
      <ul className="space-y-1">
        {item(
          'all',
          selected === null,
          () => onSelect(null),
          t('dict.deck.sets.allCards'),
          t('dict.deck.sets.cardCount', { count: totalCards }),
          // A card in two sets is due once, so the largest set count is a floor, not a sum.
          allDue,
        )}
        {sets.map((s) => {
          const mastery = setMastery(s)
          return item(
            String(s.id),
            selected === s.id,
            () => onSelect(s.id),
            name(s),
            mastery === null
              ? t('dict.deck.sets.cardCount', { count: s.cards })
              : t('dict.deck.sets.summary', {
                  cards: t('dict.deck.sets.cardCount', { count: s.cards }),
                  mastery: percent(mastery),
                }),
            s.due,
          )
        })}
      </ul>
      <Button
        variant="outline"
        size="sm"
        className="w-full"
        data-testid="deck-set-new"
        onClick={onCreate}
      >
        <Plus />
        {t('dict.deck.sets.new')}
      </Button>
      {onCreateWithAi && (
        <Button
          variant="outline"
          size="sm"
          className="w-full"
          data-testid="deck-set-new-ai"
          onClick={onCreateWithAi}
        >
          <Sparkles />
          {t('dict.deck.aiSet.open')}
        </Button>
      )}
      {onImport && (
        <Button
          variant="outline"
          size="sm"
          className="w-full"
          data-testid="deck-set-import"
          onClick={onImport}
        >
          <FileUp />
          {t('dict.deck.share.import')}
        </Button>
      )}
    </div>
  )
}

/** Create a set, or rename one (`set` given). */
export function SetDialog({
  open,
  set,
  onOpenChange,
  onSaved,
}: {
  open: boolean
  set?: DeckSet
  onOpenChange: (open: boolean) => void
  onSaved: (set: DeckSet) => void
}) {
  const { t } = useTranslation()
  const api = useDeckApi()
  const displayName = useSetName()
  const [name, setNameValue] = useState('')
  const [description, setDescription] = useState('')
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!open) return
    setNameValue(set ? displayName(set) : '')
    setDescription(set?.description ?? '')
    setFailed(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset only when the dialog opens
  }, [open, set])
  const save = async (): Promise<void> => {
    try {
      const saved = set
        ? await api.updateSet({ id: set.id, name, description })
        : await api.createSet({ name, description })
      onSaved(saved)
      onOpenChange(false)
    } catch {
      setFailed(true)
    }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[calc(100vh-1.5rem)] max-w-[min(28rem,calc(100vw-1.5rem))] overflow-y-auto"
        data-testid="deck-set-dialog"
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (name.trim()) void save()
          }}
        >
          <DialogTitle>
            {set ? t('dict.deck.sets.renameTitle') : t('dict.deck.sets.newTitle')}
          </DialogTitle>
          <DialogDescription className="sr-only">{t('dict.deck.sets.newHint')}</DialogDescription>
          <div className="space-y-1.5">
            <Label htmlFor="deck-set-name">{t('dict.deck.sets.name')}</Label>
            <Input
              id="deck-set-name"
              data-testid="deck-set-name"
              value={name}
              maxLength={100}
              autoFocus
              onChange={(e) => setNameValue(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="deck-set-description">{t('dict.deck.sets.description')}</Label>
            <Textarea
              id="deck-set-description"
              value={description}
              maxLength={500}
              rows={2}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          {failed && (
            <p role="alert" className="text-destructive text-sm">
              {t('dict.deck.failed')}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t('dict.deck.sets.cancel')}
            </Button>
            <Button type="submit" disabled={!name.trim()} data-testid="deck-set-save">
              {set ? t('dict.deck.sets.save') : t('dict.deck.sets.create')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/**
 * Asks before deleting a set, naming how many cards are in no other set; those are deleted or
 * kept in the default set.
 */
export function DeleteSetDialog({
  set,
  defaultSet,
  onOpenChange,
  onDeleted,
}: {
  set: DeckSet | null
  defaultSet: DeckSet | undefined
  onOpenChange: (open: boolean) => void
  onDeleted: () => void
}) {
  const { t } = useTranslation()
  const api = useDeckApi()
  const name = useSetName()
  const [orphans, setOrphans] = useState<number | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!set) return
    let live = true
    setOrphans(null)
    setFailed(false)
    api.setOrphans({ id: set.id }).then(
      (n) => live && setOrphans(n),
      () => live && setFailed(true),
    )
    return () => {
      live = false
    }
  }, [set, api])
  const remove = async (deleteOrphans: boolean): Promise<void> => {
    if (!set) return
    try {
      await api.deleteSet({ id: set.id, deleteOrphans })
      onDeleted()
      onOpenChange(false)
    } catch {
      setFailed(true)
    }
  }
  const keepIn = defaultSet ? name(defaultSet) : ''
  return (
    <AlertDialog open={set !== null} onOpenChange={onOpenChange}>
      <AlertDialogContent className="w-120" data-testid="deck-set-delete">
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t('dict.deck.sets.deleteTitle', { name: set ? name(set) : '' })}
          </AlertDialogTitle>
          <AlertDialogDescription data-testid="deck-set-delete-body">
            {orphans === null
              ? t('dict.loading')
              : orphans === 0
                ? t('dict.deck.sets.deleteNoCards')
                : t('dict.deck.sets.deleteBody', { count: orphans, set: keepIn })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {failed && (
          <p role="alert" className="text-destructive text-sm">
            {t('dict.deck.failed')}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel variant="outline">{t('dict.deck.sets.cancel')}</AlertDialogCancel>
          {orphans !== null && orphans > 0 && (
            <AlertDialogAction
              variant="outline"
              data-testid="deck-set-delete-keep"
              onClick={(e) => {
                e.preventDefault()
                void remove(false)
              }}
            >
              {t('dict.deck.sets.deleteKeep', { set: keepIn })}
            </AlertDialogAction>
          )}
          <AlertDialogAction
            variant="destructive"
            disabled={orphans === null}
            data-testid="deck-set-delete-confirm"
            onClick={(e) => {
              e.preventDefault()
              void remove(true)
            }}
          >
            {orphans
              ? t('dict.deck.sets.deleteWithCards', { count: orphans })
              : t('dict.deck.sets.delete')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

const KINDS: KindFilter[] = ['all', 'word', 'phrase', 'idiom']

/** "Move to": every set the cards can go to, then "New set". */
function MoveMenu({
  sets,
  children,
  onPick,
  onNew,
}: {
  sets: DeckSet[]
  /** The button that opens the menu. */
  children: ReactNode
  onPick: (set: DeckSet) => void
  onNew: () => void
}) {
  const { t } = useTranslation()
  const name = useSetName()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent>
        {sets.map((s) => (
          <DropdownMenuItem key={s.id} onSelect={() => onPick(s)}>
            {name(s)}
          </DropdownMenuItem>
        ))}
        {sets.length > 0 && <DropdownMenuSeparator />}
        <DropdownMenuItem data-testid="deck-move-new" onSelect={onNew}>
          <Plus />
          {t('dict.deck.sets.new')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/**
 * The cards of a set (or of the whole deck): search, filter by kind, move a card to another set,
 * and select several to move or copy, take out of this set, or delete. A move from the whole deck
 * leaves the cards in the chosen set only.
 */
export function CardList({
  setId,
  sets,
  version,
  onChanged,
  emptyText,
}: {
  /** null for the whole deck. */
  setId: number | null
  sets: DeckSet[]
  version: number
  onChanged: () => void
  emptyText: string
}) {
  const { t } = useTranslation()
  const api = useDeckApi()
  const name = useSetName()
  const [cards, setCards] = useState<DeckCard[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [query, setQuery] = useState('')
  const [kind, setKind] = useState<KindFilter>('all')
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [notice, setNotice] = useState<string | null>(null)
  /** Cards to delete after confirming: their last set, or the whole deck. */
  const [confirm, setConfirm] = useState<{ ids: number[]; lastSet: boolean } | null>(null)
  /** The card form: a new card (`true`) or the card being edited. */
  const [editing, setEditing] = useState<DeckCard | true | null>(null)
  /** Cards waiting for the set being created from "Move to". */
  const [toNewSet, setToNewSet] = useState<number[] | null>(null)

  useEffect(() => {
    let live = true
    api.cards(setId === null ? undefined : { setId }).then(
      (value) => {
        if (!live) return
        setCards(value)
        setSelected((prev) => new Set(value.filter((c) => prev.has(c.id)).map((c) => c.id)))
      },
      () => live && setFailed(true),
    )
    return () => {
      live = false
    }
  }, [api, setId, version])
  useEffect(() => {
    setSelected(new Set())
    setNotice(null)
  }, [setId])

  const shown = useMemo(() => filterCards(cards ?? [], query, kind), [cards, query, kind])
  const ids = [...selected]
  const others = sets.filter((s) => s.id !== setId)
  const toggle = (id: number) =>
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  const allShown = shown.length > 0 && shown.every((c) => selected.has(c.id))

  /** `done` are the cards to untick afterwards; every one unless given. */
  const run = async (work: () => Promise<string>, done?: number[]): Promise<void> => {
    try {
      setNotice((await work()) || null)
      setSelected((prev) => new Set(done ? [...prev].filter((id) => !done.includes(id)) : []))
      onChanged()
    } catch {
      setNotice(t('dict.deck.failed'))
    }
  }
  const move = (targets: number[], to: DeckSet) =>
    run(async () => {
      const count = await api.moveCards({ ids: targets, from: setId ?? undefined, to: to.id })
      return t('dict.deck.sets.moved', { count, set: name(to) })
    }, targets)
  /** The sets one card can move to: not this one, nor the one it is already alone in. */
  const targetsFor = (card: DeckCard) =>
    setId === null
      ? sets.filter((s) => card.setIds.length !== 1 || card.setIds[0] !== s.id)
      : others
  const copy = (to: DeckSet) =>
    run(async () => {
      const count = await api.copyCards({ ids, setId: to.id })
      return t('dict.deck.sets.copied', { count, set: name(to) })
    })
  const removeFromSet = () =>
    run(async () => {
      const last: number[] = []
      let removed = 0
      for (const id of ids) {
        const res = await api.removeCard({ id, setId: setId! })
        if (res === 'last') last.push(id)
        else if (res === 'removed') removed++
      }
      if (last.length) setConfirm({ ids: last, lastSet: true })
      return removed ? t('dict.deck.sets.removed', { count: removed }) : ''
    })
  const deleteCards = (targets: number[], lastSet: boolean) =>
    run(async () => {
      let deleted = 0
      for (const id of targets) {
        const res = lastSet
          ? await api.removeCard({ id, setId: setId!, deleteIfLast: true })
          : await api.removeCard({ id })
        if (res === 'deleted') deleted++
      }
      return t('dict.deck.sets.deleted', { count: deleted })
    })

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
  return (
    <div className="space-y-3 p-4" data-testid="deck-cards">
      {cards.length === 0 ? (
        <div className="space-y-3">
          <p className="text-muted-foreground text-sm" data-testid="deck-cards-empty">
            {emptyText}
          </p>
          <Button size="sm" data-testid="deck-card-new" onClick={() => setEditing(true)}>
            <Plus />
            {t('dict.deck.cardForm.newTitle')}
          </Button>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" data-testid="deck-card-new" onClick={() => setEditing(true)}>
              <Plus />
              {t('dict.deck.cardForm.newTitle')}
            </Button>
            <Input
              type="search"
              aria-label={t('dict.deck.sets.search')}
              placeholder={t('dict.deck.sets.search')}
              data-testid="deck-cards-search"
              className="h-8 w-56"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <Select value={kind} onValueChange={(v) => setKind(v as KindFilter)}>
              <SelectTrigger
                size="sm"
                className="w-36"
                aria-label={t('dict.deck.sets.kindFilter')}
                data-testid="deck-cards-kind"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {KINDS.map((k) => (
                  <SelectItem key={k} value={k}>
                    {t(k === 'all' ? 'dict.deck.sets.kindAll' : `dict.deck.kind.${k}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div
            role="toolbar"
            aria-label={t('dict.deck.sets.actions')}
            className="flex min-h-8 flex-wrap items-center gap-2"
          >
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="accent-primary size-4"
                checked={allShown}
                data-testid="deck-cards-select-all"
                onChange={() => setSelected(allShown ? new Set() : new Set(shown.map((c) => c.id)))}
              />
              {selected.size
                ? t('dict.deck.sets.selected', { count: selected.size })
                : t('dict.deck.sets.selectAll')}
            </label>
            {selected.size > 0 && (
              <>
                <MoveMenu
                  sets={others}
                  onPick={(to) => void move(ids, to)}
                  onNew={() => setToNewSet(ids)}
                >
                  <Button size="xs" variant="outline" data-testid="deck-cards-move">
                    <FolderInput />
                    {t('dict.deck.sets.moveTo')}
                  </Button>
                </MoveMenu>
                {others.length > 0 && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button size="xs" variant="outline" data-testid="deck-cards-copy">
                        <Copy />
                        {t('dict.deck.sets.copyTo')}
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent>
                      {others.map((s) => (
                        <DropdownMenuItem key={s.id} onSelect={() => void copy(s)}>
                          {name(s)}
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
                {setId !== null ? (
                  <Button
                    size="xs"
                    variant="outline"
                    data-testid="deck-cards-remove"
                    onClick={() => void removeFromSet()}
                  >
                    <Layers />
                    {t('dict.deck.sets.removeFromSet')}
                  </Button>
                ) : (
                  <Button
                    size="xs"
                    variant="outline"
                    data-testid="deck-cards-delete"
                    onClick={() => setConfirm({ ids, lastSet: false })}
                  >
                    <Trash2 />
                    {t('dict.deck.sets.deleteCards')}
                  </Button>
                )}
              </>
            )}
          </div>
          {notice && (
            <p
              role="status"
              className="text-muted-foreground text-xs"
              data-testid="deck-cards-notice"
            >
              {notice}
            </p>
          )}
          <ul className="divide-y rounded-md border" data-testid="deck-cards-list">
            {shown.map((c) => (
              <li key={c.id} className="flex items-start gap-3 px-3 py-2">
                <input
                  type="checkbox"
                  className="accent-primary mt-1 size-4 shrink-0"
                  aria-label={c.text}
                  checked={selected.has(c.id)}
                  onChange={() => toggle(c.id)}
                />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <span lang={c.language} className="font-medium wrap-break-word">
                      {c.text}
                    </span>
                    {c.kind !== 'word' && (
                      <Badge variant="outline">{t(`dict.deck.kind.${c.kind}`)}</Badge>
                    )}
                  </p>
                  {c.meaning && (
                    <p className="text-muted-foreground text-sm wrap-break-word">{c.meaning}</p>
                  )}
                </div>
                <MoveMenu
                  sets={targetsFor(c)}
                  onPick={(to) => void move([c.id], to)}
                  onNew={() => setToNewSet([c.id])}
                >
                  <Button
                    size="xs"
                    variant="ghost"
                    aria-label={t('dict.deck.sets.moveLabel', { text: c.text })}
                    title={t('dict.deck.sets.moveTo')}
                    data-testid="deck-card-move"
                  >
                    <FolderInput />
                  </Button>
                </MoveMenu>
                <Button
                  size="xs"
                  variant="ghost"
                  aria-label={t('dict.deck.cardForm.editLabel', { text: c.text })}
                  data-testid="deck-card-edit"
                  onClick={() => setEditing(c)}
                >
                  <Pencil />
                </Button>
              </li>
            ))}
          </ul>
          {shown.length === 0 && (
            <p className="text-muted-foreground text-sm">{t('dict.deck.sets.noMatch')}</p>
          )}
        </>
      )}
      <CardDialog
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
        card={editing === true || editing === null ? undefined : editing}
        setId={setId ?? undefined}
        onSaved={onChanged}
      />
      <SetDialog
        open={toNewSet !== null}
        onOpenChange={(open) => !open && setToNewSet(null)}
        onSaved={(created) => toNewSet && void move(toNewSet, created)}
      />
      <AlertDialog open={confirm !== null} onOpenChange={(open) => !open && setConfirm(null)}>
        <AlertDialogContent className="w-120" data-testid="deck-cards-confirm">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirm?.lastSet
                ? t('dict.deck.sets.lastTitle', { count: confirm.ids.length })
                : t('dict.deck.sets.deleteCardsTitle', { count: confirm?.ids.length ?? 0 })}
            </AlertDialogTitle>
            <AlertDialogDescription>{t('dict.deck.sets.deleteCardsBody')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel variant="outline">{t('dict.deck.sets.keepCards')}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              data-testid="deck-cards-confirm-delete"
              onClick={() => confirm && void deleteCards(confirm.ids, confirm.lastSet)}
            >
              {t('dict.deck.sets.deleteCardsConfirm', { count: confirm?.ids.length ?? 0 })}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
