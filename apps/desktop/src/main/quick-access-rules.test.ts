import { describe, expect, it } from 'vitest'
import { acceleratorFrom, checkShortcut } from '../shared/shortcut'
import {
  autostartEntry,
  fitBounds,
  floatingBounds,
  floatingHover,
  floatingSupport,
  isHiddenStart,
  nextToFloating,
  snapFloating,
} from './quick-access-rules'

const left = { x: 0, y: 30, width: 1440, height: 870 }
const above = { x: -567, y: -1410, width: 2560, height: 1410 }

describe('shortcuts', () => {
  it.each(['Alt+Shift+T', 'Control+Alt+K', 'Command+Shift+L', 'Alt+F9'])('accepts %s', (s) => {
    expect(checkShortcut(s, 'darwin')).toBe('ok')
  })

  it.each(['T', 'Shift+T', 'Alt', 'Alt+Shift', 'Alt+A+B', 'Foo+T', ''])('refuses %s', (s) => {
    expect(checkShortcut(s, 'darwin')).toBe('invalid')
  })

  it.each([
    ['darwin', 'Command+Space'],
    ['darwin', 'Command+Tab'],
    ['darwin', 'Command+C'],
    ['win32', 'Alt+Tab'],
    ['win32', 'Alt+F4'],
    ['linux', 'Control+V'],
  ] as const)('leaves system shortcuts alone on %s: %s', (platform, s) => {
    expect(checkShortcut(s, platform)).toBe('reserved')
  })

  it('reads the pressed keys by position, so Option on macOS does not change the letter', () => {
    const none = { ctrlKey: false, metaKey: false, altKey: false, shiftKey: false }
    expect(acceleratorFrom({ ...none, altKey: true, shiftKey: true, code: 'KeyT' }, 'darwin')).toBe(
      'Alt+Shift+T',
    )
    expect(acceleratorFrom({ ...none, metaKey: true, code: 'Digit1' }, 'darwin')).toBe('Command+1')
    expect(acceleratorFrom({ ...none, ctrlKey: true, code: 'Space' }, 'win32')).toBe(
      'Control+Space',
    )
    expect(acceleratorFrom({ ...none, altKey: true, code: 'AltLeft' }, 'win32')).toBeNull()
  })
})

describe('quick window position', () => {
  const size = { width: 420, height: 560 }

  it('opens near the top of the current screen the first time', () => {
    const b = fitBounds(null, [left, above], left, size)
    expect(b).toEqual({ x: 510, y: 117, ...size })
  })

  it('keeps a saved position that is visible', () => {
    const saved = { x: 100, y: -1000, width: 500, height: 600 }
    expect(fitBounds(saved, [left, above], left, size)).toEqual(saved)
  })

  it('brings a window back from a screen that is gone', () => {
    const b = fitBounds({ x: 100, y: -1000, width: 500, height: 600 }, [left], left, size)
    expect(b.y).toBeGreaterThanOrEqual(left.y)
    expect(b.x + b.width).toBeLessThanOrEqual(left.x + left.width)
  })

  it('never exceeds the screen', () => {
    const b = fitBounds({ x: 0, y: 30, width: 4000, height: 4000 }, [left], left, size)
    expect(b).toEqual(left)
  })
})

describe('floating button', () => {
  it('keeps one size against its side edge', () => {
    const at = { side: 'right' as const, x: 1440, y: 300 }
    expect(floatingBounds(at, [left])).toEqual({ x: 1392, y: 300, width: 48, height: 48 })
    expect(floatingBounds({ side: 'left', x: 0, y: 300 }, [left]).x).toBe(0)
  })

  const box = { x: 1392, y: 300, width: 48, height: 48 }
  const closed = { open: false, leftAt: null }
  const open = { open: true, leftAt: null }

  it('opens from the handle at the screen edge only', () => {
    expect(floatingHover(closed, { x: 1400, y: 320 }, box, 'right', 0)).toEqual(closed)
    expect(floatingHover(closed, { x: 1439, y: 320 }, box, 'right', 0)).toEqual(open)
    expect(floatingHover(closed, { x: 1439, y: 200 }, box, 'right', 0)).toEqual(closed)
    const onLeft = { ...box, x: 0 }
    expect(floatingHover(closed, { x: 2, y: 320 }, onLeft, 'left', 0)).toEqual(open)
    expect(floatingHover(closed, { x: 40, y: 320 }, onLeft, 'left', 0)).toEqual(closed)
  })

  it('stays open anywhere on the button, corners included', () => {
    for (const pointer of [
      { x: 1392, y: 300 },
      { x: 1440, y: 348 },
    ])
      expect(floatingHover(open, pointer, box, 'right', 0)).toEqual(open)
  })

  it('closes only a moment after the pointer has left', () => {
    const away = { x: 1000, y: 320 }
    const leaving = floatingHover(open, away, box, 'right', 1000)
    expect(leaving).toEqual({ open: true, leftAt: 1000 })
    expect(floatingHover(leaving, away, box, 'right', 1200)).toEqual(leaving)
    expect(floatingHover(leaving, { x: 1400, y: 320 }, box, 'right', 1200)).toEqual(open)
    expect(floatingHover(leaving, away, box, 'right', 1350)).toEqual(closed)
  })

  it('snaps to the nearest side of the screen it was dropped on', () => {
    expect(snapFloating({ x: 200, y: 500 }, [left, above])).toEqual({ side: 'left', x: 0, y: 476 })
    expect(snapFloating({ x: 1800, y: -500 }, [left, above])).toMatchObject({
      side: 'right',
      x: 1993,
    })
  })

  it('stays visible after monitors change', () => {
    const b = floatingBounds({ side: 'right', x: 1993, y: -500 }, [left])
    expect(b).toMatchObject({ x: 1392, y: 30 })
  })

  it('starts on the right of the main screen', () => {
    expect(floatingBounds(null, [left])).toMatchObject({ x: 1392 })
  })

  it('opens the quick window beside it', () => {
    const b = floatingBounds({ side: 'right', x: 1440, y: 300 }, [left])
    const q = nextToFloating(b, 'right', left, { width: 420, height: 560 })
    expect(q.x + q.width).toBeLessThanOrEqual(b.x)
    expect(q.y + q.height).toBeLessThanOrEqual(left.y + left.height)
  })

  it('is not offered on Wayland', () => {
    expect(floatingSupport('linux', { XDG_SESSION_TYPE: 'wayland' })).toBe('wayland')
    expect(floatingSupport('linux', { XDG_SESSION_TYPE: 'x11' })).toBe('available')
    expect(floatingSupport('darwin', {})).toBe('available')
  })
})

describe('start at login', () => {
  it('opens no window when started by the system at login', () => {
    expect(isHiddenStart(['engclaw', '--hidden-start'], false)).toBe(true)
    expect(isHiddenStart(['engclaw'], true)).toBe(true)
    expect(isHiddenStart(['engclaw'], false)).toBe(false)
  })

  it('writes a desktop entry for Linux with the path quoted', () => {
    const entry = autostartEntry('/home/me/My Apps/Engclaw.AppImage')
    expect(entry).toContain('Exec="/home/me/My Apps/Engclaw.AppImage" --hidden-start')
    expect(entry).toContain('[Desktop Entry]')
  })
})
