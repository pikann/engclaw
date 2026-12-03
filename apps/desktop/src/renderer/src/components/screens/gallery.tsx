import { createInstance, type i18n as I18n } from 'i18next'
import { i18nOptions, resources } from '@engclaw/i18n'
import { Button } from '@/components/ui/button'
import { addGalleryStrings } from '@/lib/gallery-strings'

/** Window presets: minimum, default and wide (IA doc §0.2). */
export const SIZES = [
  { w: 960, h: 600 },
  { w: 1280, h: 800 },
  { w: 1600, h: 900 },
] as const

/** English made about 40% longer, to check wrapping before the new languages exist. */
function lengthen(value: unknown): unknown {
  if (typeof value === 'string')
    return value
      .split(/(\{\{[^}]+\}\})/)
      .map((part) =>
        part.startsWith('{{')
          ? part
          : part.replace(/[A-Za-z]{3,}/g, (w) => w + w.slice(-Math.ceil(w.length * 0.4))),
      )
      .join('')
  return Object.fromEntries(Object.entries(value as object).map(([k, v]) => [k, lengthen(v)]))
}

export function longTextInstance(): I18n {
  const instance = createInstance()
  void instance.init({
    ...i18nOptions,
    ns: [...i18nOptions.ns],
    resources: { en: lengthen(resources.en) as (typeof resources)['en'] },
    lng: 'en',
    initAsync: false,
  })
  addGalleryStrings(instance, lengthen as (s: object) => object)
  return instance
}

export function Group<S extends string>({
  id,
  title,
  states,
  size,
  render,
}: {
  id: string
  title: string
  states: [S, string][]
  size: (typeof SIZES)[number]
  render: (state: S) => React.ReactNode
}) {
  return (
    <section aria-labelledby={`g-${id}`} className="space-y-6 border-b pb-10">
      <h2 id={`g-${id}`} className="text-2xl font-semibold">
        {title}
      </h2>
      {states.map(([state, name]) => (
        <figure key={state} className="space-y-2" data-testid={`frame-${id}-${state}`}>
          <figcaption id={`cap-${id}-${state}`} className="text-sm font-medium">
            {name}
          </figcaption>
          <div
            role="group"
            aria-labelledby={`cap-${id}-${state}`}
            className="overflow-hidden rounded-lg border shadow-sm"
            style={{ width: size.w, height: size.h }}
          >
            {render(state)}
          </div>
        </figure>
      ))}
    </section>
  )
}

export function Choices<V extends string>({
  label,
  values,
  value,
  onChange,
  testId,
}: {
  label: string
  values: readonly V[]
  value: V
  onChange: (value: V) => void
  testId: string
}) {
  return (
    <div role="group" aria-label={label} className="flex gap-2">
      {values.map((v) => (
        <Button
          key={v}
          size="sm"
          variant={value === v ? 'default' : 'outline'}
          aria-pressed={value === v}
          data-testid={`${testId}-${v}`}
          onClick={() => onChange(v)}
        >
          {v}
        </Button>
      ))}
    </div>
  )
}
