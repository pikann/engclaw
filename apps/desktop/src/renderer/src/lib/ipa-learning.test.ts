import { describe, expect, it } from 'vitest'
import { TRAIL_ROW, trailLayout, trailPath } from './ipa-learning'

const rows = (count: number, width: number) => {
  const byRow = new Map<number, number>()
  for (const p of trailLayout(count, width).nodes) byRow.set(p.row, (byRow.get(p.row) ?? 0) + 1)
  return [...byRow.values()]
}

describe('IPA learning road', () => {
  it('fits a world on one row when it can', () => {
    expect(rows(6, 680)).toEqual([6])
  })

  it('evens the rows out instead of leaving one node alone', () => {
    expect(rows(6, 520)).toEqual([3, 3])
    expect(rows(10, 680)).toEqual([5, 5])
    expect(rows(8, 560)).toEqual([4, 4])
  })

  it('keeps every node inside the pane and apart from its neighbours', () => {
    for (const width of [320, 640, 1100]) {
      const { nodes, height } = trailLayout(10, width)
      for (const p of nodes) {
        expect(p.x).toBeGreaterThan(0)
        expect(p.x).toBeLessThan(width)
        expect(p.y).toBeLessThan(height)
        expect(p.y).toBeLessThan((p.row + 1) * TRAIL_ROW)
      }
      expect(Math.abs(nodes[1]!.x - nodes[0]!.x)).toBeGreaterThanOrEqual(90)
    }
  })

  it('draws only as far as asked', () => {
    const { nodes } = trailLayout(5, 640)
    expect(trailPath(nodes, 1)).toMatch(/^M [\d.]+ [\d.]+$/)
    expect(trailPath(nodes, 3).match(/C /g)).toHaveLength(2)
  })
})
