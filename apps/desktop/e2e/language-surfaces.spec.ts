// Language controls reached from outside Settings > General, and what follows the chosen language.
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { launchApp } from './support/launch'

const openFromMenu = (app: ElectronApplication) =>
  app.evaluate(({ Menu }) => {
    const language = Menu.getApplicationMenu()!.items.find((i) => i.label === 'Language')!
    language.submenu!.items[0]!.click()
  })

async function expectPicker(page: Page) {
  await expect(page.getByTestId('language-picker')).toHaveCount(1)
  await expect(page.getByTestId('language-search')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('language-picker')).toHaveCount(0)
}

test('the app menu opens the language picker from any screen and any Settings tab', async () => {
  const { app, page } = await launchApp()
  try {
    await expect(page.getByTestId('home')).toBeVisible()
    await openFromMenu(app)
    await expectPicker(page)
    await page.getByTestId('nav-practice').click()
    await openFromMenu(app)
    await expectPicker(page)
    await page.getByTestId('nav-settings').click()
    await openFromMenu(app)
    await expectPicker(page)
    await page.getByRole('tab', { name: 'Privacy' }).click()
    await openFromMenu(app)
    await expectPicker(page)
  } finally {
    await app.close()
  }
})

test('the pronunciation guide control is named by its setting and its value', async () => {
  const { app, page } = await launchApp()
  try {
    await page.getByTestId('nav-settings').click()
    await expect(page.getByTestId('pronunciation-guide-language')).toHaveAccessibleName(
      'Pronunciation guide language Follow interface language',
    )
  } finally {
    await app.close()
  }
})
