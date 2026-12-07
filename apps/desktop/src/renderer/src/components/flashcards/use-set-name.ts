import { useTranslation } from 'react-i18next'
import type { DeckSet } from '@engclaw/ipc-contract'
import { setName } from '@/lib/deck'

/** The display name of a set, with the default set's built-in name translated. */
export function useSetName(): (set: Pick<DeckSet, 'name' | 'isDefault'>) => string {
  const { t } = useTranslation()
  return (set) => setName(set, t('dict.deck.sets.defaultName'))
}
