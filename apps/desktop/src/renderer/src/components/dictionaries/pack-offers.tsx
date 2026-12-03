import { useId, useState } from 'react'
import { Download } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { DictionaryPack } from '@engclaw/ipc-contract'
import { PackStatus } from '@/components/dictionaries/pack-download'
import { pairText } from '@/components/dictionaries/dictionary-text'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { languageName } from '@/lib/dictionaries'
import { isForReader, offeredPacks } from '@/lib/dictionary-packs'
import { formatBytes, formatNumber, isolateLtr } from '@/lib/format'
import type { useDictionaryPacks } from '@/lib/use-dictionary-packs'

function Offer({
  pack,
  downloads,
}: {
  pack: DictionaryPack
  downloads: ReturnType<typeof useDictionaryPacks>
}) {
  const { t, i18n } = useTranslation()
  return (
    <li className="bg-card space-y-1 rounded-lg border p-3" data-testid={`offer-${pack.id}`}>
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1 basis-60 space-y-0.5">
          <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
            <span dir="auto">{pairText(i18n.language, pack)}</span>
            {isForReader(pack, i18n.language) && (
              <Badge variant="secondary">{t('screens.onboarding.dictionary.recommended')}</Badge>
            )}
          </p>
          <p className="text-muted-foreground text-xs">
            {[
              isolateLtr(formatBytes(pack.sizeBytes, i18n.language)),
              t('dictionaries.entries', {
                count: pack.entries,
                formatted: formatNumber(pack.entries, i18n.language),
              }),
              pack.license,
            ].join(' · ')}
          </p>
        </div>
        {!pack.downloading && (
          <Button
            variant="outline"
            size="sm"
            aria-label={`${t('models.download')}: ${pack.name}`}
            onClick={() => void downloads.download(pack.id)}
          >
            <Download aria-hidden="true" />
            {t('models.download')}
          </Button>
        )}
      </div>
      <PackStatus pack={pack} downloads={downloads} />
    </li>
  )
}

/** Ready-made dictionaries still to be had: the reader's own language up front, the rest on request. */
export function PackOffers({ downloads }: { downloads: ReturnType<typeof useDictionaryPacks> }) {
  const { t, i18n } = useTranslation()
  const listId = useId()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const names = (tag: string) => [languageName(tag, i18n.language), languageName(tag, tag)]
  const all = offeredPacks(downloads.packs ?? [], '', names, i18n.language)
  if (!all.length) return null
  // What is wanted or already on its way stays in view.
  const upFront = all.filter(
    (p) => isForReader(p, i18n.language) || p.downloading || downloads.errors[p.id],
  )
  const rest = offeredPacks(downloads.packs ?? [], query, names, i18n.language).filter(
    (p) => !upFront.some((u) => u.id === p.id),
  )
  return (
    <div className="space-y-2">
      {upFront.length > 0 && (
        <ul className="space-y-2">
          {upFront.map((p) => (
            <Offer key={p.id} pack={p} downloads={downloads} />
          ))}
        </ul>
      )}
      <Button
        variant="link"
        size="sm"
        className="px-0"
        aria-expanded={open}
        aria-controls={listId}
        data-testid="more-dictionaries"
        onClick={() => setOpen(!open)}
      >
        {t('screens.onboarding.dictionary.more')}
      </Button>
      {open && (
        <div id={listId} className="space-y-2">
          <Input
            type="search"
            aria-label={t('screens.onboarding.dictionary.moreSearch')}
            placeholder={t('screens.onboarding.dictionary.moreSearch')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <ul aria-label={t('screens.onboarding.dictionary.more')} className="space-y-2">
            {rest.map((p) => (
              <Offer key={p.id} pack={p} downloads={downloads} />
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
