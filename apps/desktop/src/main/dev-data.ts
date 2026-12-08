import { app } from 'electron'
import { join } from 'node:path'

// An unpackaged run (`bun run dev`) keeps its data apart from the installed app, which would
// otherwise share the same userData folder. An explicit --user-data-dir (the e2e tests) still wins.
// Imported first by index.ts, before anything reads userData.
if (!app.isPackaged && !app.commandLine.hasSwitch('user-data-dir')) {
  app.setPath(
    'userData',
    process.env['ENGCLAW_DEV_USER_DATA'] || join(app.getPath('appData'), '@engclaw', 'desktop-dev'),
  )
}
