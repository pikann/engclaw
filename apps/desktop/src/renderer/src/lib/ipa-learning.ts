/** Pure geometry of the IPA learning road: one short stretch per world, read top to bottom. */
import { NODE } from './game-map'

export const TRAIL_ROW = 120
const PAD_X = 64
const SLOT = 104
const MAX_PITCH = 160
const WAVE = 12

export interface Trail {
  height: number
  nodes: { x: number; y: number; row: number }[]
}

/**
 * Nodes run left to right, then back on the next row, with the game map's gentle wave. Rows are
 * evened out so a world never ends on a lone node.
 */
export function trailLayout(count: number, width: number): Trail {
  const fit = Math.max(2, Math.floor((width - PAD_X * 2) / SLOT) + 1)
  const perRow = Math.max(1, Math.ceil(count / Math.ceil(count / fit)))
  const pitch = Math.min(MAX_PITCH, (width - PAD_X * 2) / Math.max(1, perRow - 1))
  const minX = (width - (perRow - 1) * pitch) / 2
  const nodes = Array.from({ length: count }, (_, i) => {
    const row = Math.floor(i / perRow)
    const k = i % perRow
    const column = row % 2 === 0 ? k : perRow - 1 - k
    return {
      x: minX + column * pitch,
      y: row * TRAIL_ROW + NODE / 2 + WAVE + (k % 2 === 0 ? WAVE : -WAVE),
      row,
    }
  })
  return { height: Math.ceil(count / perRow) * TRAIL_ROW + WAVE, nodes }
}

/** The road through the first `upTo` nodes, looping out to the side where a row ends. */
export function trailPath(nodes: Trail['nodes'], upTo = nodes.length): string {
  return nodes
    .slice(0, upTo)
    .map((p, i) => {
      if (i === 0) return `M ${p.x} ${p.y}`
      const a = nodes[i - 1]!
      if (a.row === p.row) {
        const mid = (a.x + p.x) / 2
        return `C ${mid} ${a.y} ${mid} ${p.y} ${p.x} ${p.y}`
      }
      const edge = a.x + (a.row % 2 === 0 ? PAD_X : -PAD_X) * 0.9
      return `C ${edge} ${a.y} ${edge} ${p.y} ${p.x} ${p.y}`
    })
    .join(' ')
}

/** The sound played last, so the map opens where the learner left it. */
export const LAST_SOUND_KEY = 'engclaw.sounds.last'
