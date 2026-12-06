import { app, BrowserWindow, Menu, dialog, type MenuItemConstructorOptions } from 'electron'
import { pickerLocales, localeName, type Locale } from '@engclaw/i18n'
import { IPC } from '@engclaw/ipc-contract'
import { t } from './i18n'
import { checkForUpdatesFromMenu } from './updater'

/** Up to this many languages the menu lists them all; beyond it one item opens the searchable picker. */
const MENU_LIST_LIMIT = 8

export function buildMenu(current: Locale, onLanguage: (l: Locale) => void): void {
  const isMac = process.platform === 'darwin'
  const name = app.name
  const template: MenuItemConstructorOptions[] = [
    ...(isMac
      ? [
          {
            label: name,
            submenu: [
              { role: 'about', label: t('menu.about', { name }) },
              { label: t('menu.checkForUpdates'), click: () => void checkForUpdatesFromMenu() },
              { type: 'separator' },
              { role: 'quit', label: t('menu.quit', { name }) },
            ],
          } as MenuItemConstructorOptions,
        ]
      : []),
    {
      label: t('menu.file'),
      submenu: [
        isMac
          ? { role: 'close', label: t('menu.close') }
          : { role: 'quit', label: t('menu.quit', { name }) },
      ],
    },
    {
      label: t('menu.edit'),
      submenu: [
        { role: 'undo', label: t('menu.undo') },
        { role: 'redo', label: t('menu.redo') },
        { type: 'separator' },
        { role: 'cut', label: t('menu.cut') },
        { role: 'copy', label: t('menu.copy') },
        { role: 'paste', label: t('menu.paste') },
        { role: 'selectAll', label: t('menu.selectAll') },
      ],
    },
    {
      label: t('menu.view'),
      submenu: [
        { role: 'reload', label: t('menu.reload') },
        { role: 'toggleDevTools', label: t('menu.toggleDevTools') },
        { type: 'separator' },
        { role: 'togglefullscreen', label: t('menu.toggleFullScreen') },
      ],
    },
    {
      label: t('menu.language'),
      submenu:
        pickerLocales().length <= MENU_LIST_LIMIT
          ? pickerLocales().map((l) => ({
              label: localeName(l),
              type: 'radio' as const,
              checked: l === current,
              click: () => onLanguage(l),
            }))
          : [
              {
                label: t('menu.chooseLanguage', { language: localeName(current) }),
                click: () => {
                  const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
                  win?.webContents.send(IPC.settingsOpenLanguagePicker, null)
                },
              },
            ],
    },
    {
      label: t('menu.window'),
      submenu: [
        { role: 'minimize', label: t('menu.minimize') },
        { role: 'zoom', label: t('menu.zoom') },
      ],
    },
    ...(isMac
      ? []
      : [
          {
            label: t('menu.help'),
            submenu: [
              { label: t('menu.checkForUpdates'), click: () => void checkForUpdatesFromMenu() },
            ],
          } as MenuItemConstructorOptions,
        ]),
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

/** Localized "update ready" prompt; resolves true when the user chooses to restart. */
export async function promptUpdateReady(win: BrowserWindow, version: string): Promise<boolean> {
  const { response } = await dialog.showMessageBox(win, {
    type: 'info',
    title: t('dialog.updateReadyTitle'),
    message: t('dialog.updateReadyMessage', { version }),
    buttons: [t('dialog.restart'), t('dialog.later')],
    defaultId: 0,
    cancelId: 1,
  })
  return response === 0
}
