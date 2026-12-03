import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Logo } from '@/components/ui/logo'
import { useQuickAccess } from '@/lib/use-quick-access'
import { cn } from '@/lib/utils'

/** Movement, in pixels, after which a press is a drag rather than a click. */
const SLOP = 4

/**
 * The floating button (ENGC-231). Its window keeps one size and never takes focus; keyboard users
 * have the shortcut and the tray instead. The main process watches the pointer, lets clicks through
 * the window while the button rests, and says when to slide it out.
 */
export function FloatingPage() {
  const { t } = useTranslation()
  const state = useQuickAccess()
  const right = (state?.floatingSide ?? 'right') === 'right'
  const press = useRef<{ x: number; y: number; dragging: boolean } | null>(null)
  const [dragging, setDragging] = useState(false)
  const open = dragging || (state?.floatingOpen ?? false)
  const act = (action: Parameters<typeof window.engclaw.quick.floating>[0]) =>
    void window.engclaw.quick.floating(action)

  useEffect(() => {
    document.documentElement.style.background = 'transparent'
    document.body.style.background = 'transparent'
  }, [])

  return (
    // Physical sides on purpose: the screen edge does not move in a right-to-left interface.
    <button
      type="button"
      dir="ltr"
      data-testid="floating-button"
      data-open={open}
      aria-label={t('translator.quick.floating')}
      title={t('translator.quick.floating')}
      className={cn(
        'relative block h-screen w-screen overflow-hidden outline-none',
        dragging ? 'cursor-grabbing' : 'cursor-pointer',
      )}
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
      {/* The colours of the app icon in both themes, as it floats over other applications. */}
      <span
        data-testid="floating-handle"
        className={cn(
          'absolute top-0.5 flex size-11 items-center justify-center bg-[#007A7B] text-white',
          'transition-[translate,scale,opacity,border-radius] duration-200 ease-out',
          right ? 'right-0 origin-right' : 'left-0 origin-left',
          // Square against the screen edge, round towards the screen; round all over in the air.
          dragging ? 'rounded-xl' : right ? 'rounded-l-xl' : 'rounded-r-xl',
          // Resting: all but 6px slid past the edge, shorter and faint.
          !open && 'scale-y-75 opacity-35',
          !open && (right ? 'translate-x-[38px]' : '-translate-x-[38px]'),
        )}
      >
        <Logo
          className={cn('h-5 transition-opacity duration-200', open ? 'opacity-100' : 'opacity-0')}
        />
      </span>
    </button>
  )
}
