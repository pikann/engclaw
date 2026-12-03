import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Logo } from '@/components/ui/logo'
import { useQuickAccess } from '@/lib/use-quick-access'
import { cn } from '@/lib/utils'

/** Movement, in pixels, after which a press is a drag rather than a click. */
const SLOP = 4

/**
 * The floating button (ENGC-231). Its window never takes focus; keyboard users have the shortcut and
 * the tray instead. The main process moves the window.
 */
export function FloatingPage() {
  const { t } = useTranslation()
  const side = useQuickAccess()?.floatingSide ?? 'right'
  const press = useRef<{ x: number; y: number; dragging: boolean } | null>(null)
  const [dragging, setDragging] = useState(false)
  const act = (action: Parameters<typeof window.engclaw.quick.floating>[0]) =>
    void window.engclaw.quick.floating(action)

  useEffect(() => {
    document.documentElement.style.background = 'transparent'
    document.body.style.background = 'transparent'
  }, [])

  return (
    // Physical sides on purpose: the screen edge does not move in a right-to-left interface.
    // While resting the window is narrow, so the button shows only its inner half.
    <div
      dir="ltr"
      className={cn(
        'flex h-screen items-center overflow-hidden min-[40px]:justify-center',
        side === 'right' ? 'justify-start' : 'justify-end',
      )}
    >
      <button
        type="button"
        data-testid="floating-button"
        aria-label={t('translator.quick.floating')}
        title={t('translator.quick.floating')}
        className={cn(
          'bg-primary text-primary-foreground flex size-11 shrink-0 items-center rounded-full min-[40px]:justify-center',
          side === 'right' ? 'justify-start ps-1' : 'justify-end pe-1',
          dragging ? 'cursor-grabbing' : 'cursor-pointer',
        )}
        onPointerEnter={() => act('over')}
        onPointerLeave={() => !press.current && act('out')}
        onPointerDown={(e) => {
          if (e.button !== 0) return
          e.currentTarget.setPointerCapture(e.pointerId)
          press.current = { x: e.screenX, y: e.screenY, dragging: false }
        }}
        onPointerMove={(e) => {
          const p = press.current
          if (!p) return
          if (!p.dragging && Math.hypot(e.screenX - p.x, e.screenY - p.y) < SLOP) return
          p.dragging = true
          setDragging(true)
          act('drag')
        }}
        onPointerUp={(e) => {
          if (e.button !== 0 || !press.current) return
          act(press.current.dragging ? 'drop' : 'open')
          press.current = null
          setDragging(false)
        }}
        onContextMenu={(e) => {
          e.preventDefault()
          act('menu')
        }}
      >
        <Logo className="h-4 min-[40px]:h-5" />
      </button>
    </div>
  )
}
