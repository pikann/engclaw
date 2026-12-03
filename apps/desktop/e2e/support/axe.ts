import type { Page } from '@playwright/test'
import axe from 'axe-core'

/** Serious and critical accessibility violations on the page as it is now. */
export async function seriousViolations(page: Page) {
  await page.waitForTimeout(400)
  // A hidden window produces no frames on Linux/Windows, which freezes theme colour transitions
  // half-way; drop them so axe reads the final colours.
  await page.evaluate(() => {
    const style = document.createElement('style')
    style.textContent = '*, *::before, *::after { transition: none !important }'
    document.head.append(style)
  })
  await page.evaluate(axe.source)
  const violations = await page.evaluate(async () => {
    const result = await (window as unknown as { axe: typeof axe }).axe.run(document, {
      runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'],
    })
    return result.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      targets: v.nodes.map((n) => n.target.join(' ')),
    }))
  })
  return violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
}
