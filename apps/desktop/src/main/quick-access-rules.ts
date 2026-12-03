/** Pure decisions behind quick access (no Electron imports), so they are unit-testable. */

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export interface FloatingPosition {
  side: 'left' | 'right'
  /** The screen edge the button hangs on, and its top. */
  x: number
  y: number
}

export const QUICK_SIZE = { width: 420, height: 560 }
export const QUICK_MIN_SIZE = { width: 360, height: 420 }
const FLOAT = { rest: 24, hover: 52, height: 48 }

const clamp = (v: number, min: number, max: number): number =>
  Math.min(Math.max(v, min), Math.max(min, max))

const overlap = (a: Rect, b: Rect): number =>
  Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y))

const inside = (r: Rect, area: Rect): Rect => {
  const width = Math.min(r.width, area.width)
  const height = Math.min(r.height, area.height)
  return {
    width,
    height,
    x: clamp(r.x, area.x, area.x + area.width - width),
    y: clamp(r.y, area.y, area.y + area.height - height),
  }
}

/** Where the quick window opens: where it was, if a screen still shows it. */
export function fitBounds(
  saved: Rect | null,
  areas: Rect[],
  current: Rect,
  size: { width: number; height: number },
): Rect {
  const home = saved && areas.find((a) => overlap(saved, a) > 0)
  if (saved && home) return inside(saved, home)
  const { width, height } = saved ?? size
  return inside(
    {
      width,
      height,
      x: Math.round(current.x + (current.width - width) / 2),
      y: Math.round(current.y + current.height / 10),
    },
    current,
  )
}

/**
 * The window of the floating button. It stays inside the screen and shows only part of the button
 * while resting: an edge shared with another monitor would otherwise show the "hidden" half there.
 * The first area is the main screen.
 */
export function floatingBounds(at: FloatingPosition | null, areas: Rect[], hovered: boolean): Rect {
  const main = areas[0]!
  const home = at
    ? areas.find(
        (a) => at.x === (at.side === 'left' ? a.x : a.x + a.width) && at.y >= a.y - FLOAT.height,
      )
    : undefined
  const area = home ?? main
  const side = at?.side ?? 'right'
  const width = hovered ? FLOAT.hover : FLOAT.rest
  return {
    width,
    height: FLOAT.height,
    x: side === 'left' ? area.x : area.x + area.width - width,
    // A button from a screen that is gone goes to the top of the same side.
    y: clamp(
      at ? (home ? at.y : area.y) : Math.round(area.y + area.height / 3),
      area.y,
      area.y + area.height - FLOAT.height,
    ),
  }
}

const distance = (p: { x: number; y: number }, a: Rect): number =>
  Math.hypot(p.x - clamp(p.x, a.x, a.x + a.width), p.y - clamp(p.y, a.y, a.y + a.height))

/** Where a dragged button settles: the nearer side edge of the screen under the pointer. */
export function snapFloating(pointer: { x: number; y: number }, areas: Rect[]): FloatingPosition {
  const area = [...areas].sort((a, b) => distance(pointer, a) - distance(pointer, b))[0]!
  const side = pointer.x < area.x + area.width / 2 ? 'left' : 'right'
  return {
    side,
    x: side === 'left' ? area.x : area.x + area.width,
    y: clamp(pointer.y - FLOAT.height / 2, area.y, area.y + area.height - FLOAT.height),
  }
}

export function nextToFloating(
  button: Rect,
  side: 'left' | 'right',
  area: Rect,
  size: { width: number; height: number },
): Rect {
  return inside(
    {
      ...size,
      x: side === 'left' ? button.x + button.width + 8 : button.x - size.width - 8,
      y: button.y - 24,
    },
    area,
  )
}

export function floatingSupport(
  platform: string,
  env: Record<string, string | undefined>,
): 'available' | 'wayland' {
  // Wayland lets no application place its windows or keep them on top.
  return platform === 'linux' && env['XDG_SESSION_TYPE'] === 'wayland' ? 'wayland' : 'available'
}

export const HIDDEN_START_ARG = '--hidden-start'

export const isHiddenStart = (argv: string[], openedAtLogin: boolean): boolean =>
  openedAtLogin || argv.includes(HIDDEN_START_ARG)

export function autostartEntry(executable: string): string {
  const quoted = `"${executable.replace(/(["\\$`])/g, '\\$1')}"`
  return [
    '[Desktop Entry]',
    'Type=Application',
    'Name=Engclaw',
    `Exec=${quoted} ${HIDDEN_START_ARG}`,
    'X-GNOME-Autostart-enabled=true',
    '',
  ].join('\n')
}
