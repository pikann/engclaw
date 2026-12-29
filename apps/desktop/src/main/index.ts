import './dev-data'
import './dev-env'
import { readFileSync } from 'node:fs'
import { ChineseDictionary, readCedict } from './chinese-dictionary'
import { app, BrowserWindow, net, protocol, systemPreferences, utilityProcess } from 'electron'
import { join, normalize } from 'node:path'
import { pathToFileURL } from 'node:url'
import { IPC, type YouTubeResult } from '@engclaw/ipc-contract'
import { isLocale, registerPseudoLocale, type Locale } from '@engclaw/i18n'
import { changeMainLanguage, initMainI18n } from './i18n'
import { handle } from './ipc'
import { buildMenu } from './menu'
import { APP_ORIGIN } from './security-policy'
import { hardenWindow, installSessionSecurity, secureWebPreferences } from './security'
import { registerModelHandlers } from './models'
import { registerStoreHandlers } from './history'
import { registerInferenceHandlers } from './inference'
import { registerTtsHandlers } from './tts'
import { registerDeckHandlers } from './deck'
import { registerDictionaryHandlers } from './dictionary'
import { registerGameHandlers } from './game'
import { registerSoundHandlers } from './sounds'
import { ExampleWriter } from './llm/flashcard-examples'
import { SetWriter } from './llm/flashcard-set'
import type { ProviderConfig } from './llm/provider'
import { LlmProviderResolver } from './llm/resolver'
import { registerLlmHandlers } from './llm/register'
import { registerEngclawHandlers } from './engclaw/register'
import { registerSync } from './sync/register'
import { registerTranslateHandlers } from './translate-ipc'
import { registerWritingHandlers } from './writing-ipc'
import { registerAgentHandlers } from './agent/register'
import { registerLocalApi } from './local-api/register'
import { UtilityClient } from './utility-client'
import { loadLanguage, saveLanguage } from './settings'
import { InnertubeAdapter, YouTubeError, parseVideoId } from '@engclaw/youtube'
import { PlayerController } from './player'
import { AudioRangeCache } from './audio-range-cache'
import { CachedYouTube } from './youtube-cache'
import { startAutoUpdate } from './updater'
import { QuickAccess } from './quick-access'
import { isHiddenStart } from './quick-access-rules'
import { appendInferenceLog } from './inference-log'

const rendererDir = join(__dirname, '../renderer')

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
])

function registerAppProtocol(): void {
  protocol.handle('app', (request) => {
    const { pathname } = new URL(request.url)
    const rel = pathname === '/' ? 'index.html' : decodeURIComponent(pathname.slice(1))
    const file = normalize(join(rendererDir, rel))
    if (!file.startsWith(rendererDir)) return new Response('Forbidden', { status: 403 })
    return net.fetch(pathToFileURL(file).toString())
  })
}

// E2E headless mode: windows are still created and rendered, just never shown. A hidden window is
// otherwise throttled, which stalls CSS transitions and makes axe read mid-transition colours.
const headless = !app.isPackaged && process.env['ENGCLAW_E2E_HEADLESS'] === '1'

/** A window of the app at `route`, hardened like every other one. */
function createAppWindow(
  route: string,
  options: Electron.BrowserWindowConstructorOptions,
): BrowserWindow {
  const win = new BrowserWindow({
    ...options,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      ...secureWebPreferences,
      ...((headless || options.webPreferences?.backgroundThrottling === false) && {
        backgroundThrottling: false,
      }),
    },
  })
  hardenWindow(win)
  const base = process.env['ELECTRON_RENDERER_URL'] ?? `${APP_ORIGIN}/`
  void win.loadURL(route === '/' ? base : `${base}#${route}`)
  return win
}

function createWindow(route = '/'): BrowserWindow {
  const win = createAppWindow(route, {
    width: 1100,
    height: 760,
    minWidth: 960,
    minHeight: 600,
    useContentSize: true,
    show: false,
  })
  if (!headless) win.once('ready-to-show', () => win.show())
  // On Windows/Linux a never-shown window still has its rAF throttled to ~1fps (and transitions
  // stall), regardless of backgroundThrottling. CI shows it without stealing focus; macOS is fine.
  else if (process.env['CI'] && process.platform !== 'darwin')
    win.once('ready-to-show', () => win.showInactive())
  if (process.env['ENGCLAW_PERF'])
    win.once('ready-to-show', () =>
      console.log(`PERF cold-start-ms=${Math.round(process.uptime() * 1000)}`),
    )
  return win
}

function startUtility(): Electron.UtilityProcess {
  // stdio is piped so a native crash leaves its last output in the log file (inference.log).
  const child = utilityProcess.fork(join(__dirname, 'utility.js'), [], {
    serviceName: 'engclaw-inference',
    stdio: 'pipe',
  })
  const log = (chunk: Buffer | string): void => appendInferenceLog(String(chunk))
  child.stdout?.on('data', log)
  child.stderr?.on('data', log)
  child.on('spawn', () => log(`spawned pid=${child.pid} ${process.platform}-${process.arch}\n`))
  child.on('exit', (code) => log(`exited code=${code}\n`))
  child.on('message', (m) => console.log('[utility]', m))
  child.postMessage({ type: 'hello' })
  return child
}

/** Packaging smoke test (ENGC-54): run the native-module checks in the utility process, print, exit. */
function runSmoke(child: Electron.UtilityProcess): void {
  const modelPath = app.isPackaged ? process.resourcesPath : join(app.getAppPath(), 'resources')
  child.on('message', (m: { type?: string; report?: unknown }) => {
    if (m.type !== 'smoke') return
    const mic =
      process.platform === 'darwin' || process.platform === 'win32'
        ? systemPreferences.getMediaAccessStatus('microphone')
        : 'n/a'
    const report = { ...(m.report as object), microphoneStatus: mic, packaged: app.isPackaged }
    console.log('SMOKE_RESULT ' + JSON.stringify(report))
    const r = m.report as { sqlite: { ok: boolean }; ort: { ok: boolean }; espeak: { ok: boolean } }
    child.removeAllListeners('exit')
    app.exit(r.sqlite.ok && r.ort.ok && r.espeak.ok ? 0 : 1)
  })
  child.on('exit', (code) => {
    console.log('SMOKE_RESULT utility exited early code=' + code)
    app.exit(2)
  })
  child.postMessage({ type: 'smoke', modelPath: join(modelPath, 'add.onnx') })
  setTimeout(() => app.exit(3), 90_000)
}

const youtube = new InnertubeAdapter({
  log: appendInferenceLog,
  fetch: (url, init) => net.fetch(url instanceof URL ? url.href : url, init),
})

async function yt<T>(fn: () => Promise<T>): Promise<YouTubeResult<T>> {
  try {
    return { ok: true, value: await fn() }
  } catch (e) {
    if (e instanceof YouTubeError) return { ok: false, code: e.code, message: e.message }
    return { ok: false, code: 'EXTRACTOR_BROKEN', message: String(e) }
  }
}

const players = new WeakMap<BrowserWindow, PlayerController>()

function registerPlayerHandlers(): void {
  const playerFor = (e: Electron.IpcMainInvokeEvent): PlayerController | null => {
    const win = BrowserWindow.fromWebContents(e.sender)
    if (!win) return null
    let player = players.get(win)
    if (!player) players.set(win, (player = new PlayerController(win)))
    return player
  }
  handle(IPC.playerLoad, async ({ videoId }, e) => {
    await playerFor(e)?.load(parseVideoId(videoId))
    return null
  })
  handle(IPC.playerBounds, (bounds, e) => {
    playerFor(e)?.setBounds(bounds)
    return null
  })
  handle(IPC.playerCommand, (command, e) => {
    playerFor(e)?.command(command)
    return null
  })
  handle(IPC.playerClose, (_req, e) => {
    playerFor(e)?.close()
    return null
  })
}

let language: Locale = 'en'
let quickAccess: QuickAccess | undefined
let mainWindow: BrowserWindow | null = null
/** Set once the app is ready to open windows. */
let openMain: (route?: string) => void = () => {}

// One copy of the app: starting it again shows the running one. Development and E2E runs start
// several side by side, so only packaged builds (or a test that asks) take the lock.
const single = app.isPackaged || process.env['ENGCLAW_SINGLE_INSTANCE'] === '1'
const first = !single || app.requestSingleInstanceLock()
if (!first) app.quit()
else app.on('second-instance', () => openMain())

async function setLanguage(next: Locale): Promise<void> {
  language = next
  saveLanguage(next)
  await changeMainLanguage(next)
  buildMenu(next, (l) => void setLanguage(l))
  quickAccess?.refreshMenu()
  for (const w of BrowserWindow.getAllWindows())
    w.webContents.send(IPC.settingsLanguageChanged, next)
}

// The pseudo-locale (en-XA) is for development builds and the gallery/E2E build only.
if (import.meta.env.DEV || import.meta.env['VITE_DESIGN_SYSTEM'] === '1') registerPseudoLocale()

void app.whenReady().then(async () => {
  if (!first) return
  language = loadLanguage()
  await initMainI18n(language)
  buildMenu(language, (l) => void setLanguage(l))
  registerAppProtocol()
  installSessionSecurity()
  handle(IPC.ping, (req) => ({ echo: req.message, platform: process.platform }))
  handle(IPC.settingsGetLanguage, () => language)
  handle(IPC.settingsSetLanguage, async ({ language: next }) => {
    if (isLocale(next)) await setLanguage(next)
    return language
  })
  // Which provider the AI features use is decided in one place, once the settings store exists.
  let llmResolver: LlmProviderResolver | null = null
  const resolver = (): LlmProviderResolver => llmResolver!
  const llmConfig = registerLlmHandlers(resolver)
  const engclawAccount = registerEngclawHandlers()
  let removeDictionaries = (): void => {}
  const store = registerStoreHandlers(() => {
    llmConfig.clear()
    engclawAccount.clear()
    removeDictionaries()
    // After the settings are wiped.
    setImmediate(() => quickAccess?.reset())
  })
  llmResolver = new LlmProviderResolver({
    custom: () => llmConfig.load(),
    source: () => store.settings.get().llmSource,
    engclaw: () => engclawAccount.aiProvider(),
  })
  const providerConfig = (): ProviderConfig | null => resolver().resolve()
  registerSync(store, engclawAccount)
  const chineseDictionary = new ChineseDictionary(() =>
    readCedict(
      app.isPackaged
        ? join(process.resourcesPath, 'cedict.txt.gz')
        : join(app.getAppPath(), 'resources/data/cedict.txt.gz'),
    ),
  )
  const dictionaries = registerDictionaryHandlers(store, chineseDictionary)
  const openDictionary = dictionaries.open
  removeDictionaries = dictionaries.clear
  registerAgentHandlers(providerConfig, store, openDictionary, chineseDictionary, () =>
    readFileSync(
      app.isPackaged
        ? join(process.resourcesPath, 'similar-words.txt')
        : join(app.getAppPath(), 'resources/data/similar-words.txt'),
      'utf8',
    ),
  )
  const models = registerModelHandlers()
  const cachedYoutube = new CachedYouTube(
    youtube,
    store.videos,
    new AudioRangeCache(join(app.getPath('temp'), 'engclaw-audio'), 200 * 1024 * 1024),
  )
  handle(IPC.youtubeMeta, ({ videoId }) => yt(() => cachedYoutube.meta(parseVideoId(videoId))))
  handle(IPC.youtubeTranscript, ({ videoId, lang }) =>
    yt(() => cachedYoutube.transcript(parseVideoId(videoId), lang)),
  )
  handle(IPC.youtubeSaveGeneratedTranscript, ({ videoId, language, cues }) => {
    cachedYoutube.saveGeneratedTranscript(parseVideoId(videoId), language, cues)
    return null
  })
  handle(IPC.youtubeAudioRange, ({ videoId, start, end }) =>
    yt(() => cachedYoutube.audioRange(parseVideoId(videoId), start, end)),
  )
  handle(IPC.youtubeRecent, () => cachedYoutube.recent())
  handle(IPC.youtubeGetSettings, ({ videoId }) => store.videos.getSettings(parseVideoId(videoId)))
  handle(IPC.youtubeSaveSettings, ({ videoId, settings }) => {
    store.videos.saveSettings(parseVideoId(videoId), settings)
    return null
  })
  registerPlayerHandlers()
  registerGameHandlers(store.game)
  const translate = registerTranslateHandlers(providerConfig, store, () => language)
  registerWritingHandlers(providerConfig, store, () => language)
  registerSoundHandlers(store.sounds)
  registerDeckHandlers(store, openDictionary, {
    writer: new ExampleWriter({
      loadConfig: providerConfig,
      fetch: (url, init) => net.fetch(url, init),
    }),
    setWriter: new SetWriter({
      loadConfig: providerConfig,
      fetch: (url, init) => net.fetch(url, init),
    }),
    appLanguage: () => language,
  })
  const resources = app.isPackaged ? process.resourcesPath : join(app.getAppPath(), 'resources')
  const inference = new UtilityClient(startUtility)
  openMain = (route) => {
    if (mainWindow) {
      if (route) mainWindow.webContents.send(IPC.appNavigate, { route })
      if (mainWindow.isMinimized()) mainWindow.restore()
      if (!headless) {
        mainWindow.show()
        mainWindow.focus()
      }
      return
    }
    quickAccess?.mainOpened()
    const win = createWindow(route)
    mainWindow = win
    win.on('closed', () => {
      mainWindow = null
      if (!quickAccess?.keepsRunning) {
        // The quick window and floating button must not keep a closed app alive.
        if (quickAccess) app.quit()
        return
      }
      // Idle in the tray, nothing needs the speech models.
      inference.release()
      quickAccess.mainClosed()
    })
  }
  quickAccess = new QuickAccess({
    settings: store.settings,
    resources,
    createWindow: createAppWindow,
    showMain: (route) => openMain(route),
    handOff: (entry) => translate.handOff(entry),
    hasMain: () => mainWindow !== null,
    headless,
  })
  quickAccess.registerHandlers()
  const atLogin = process.platform === 'darwin' && app.getLoginItemSettings().wasOpenedAtLogin
  // A login start opens no window, as long as the tray is there to open one from.
  const hidden = isHiddenStart(process.argv, atLogin) && quickAccess.wanted
  // The main window comes first, before the floating button's.
  if (!hidden) openMain()
  quickAccess.start()
  if (hidden) quickAccess.startedInBackground()
  app.on('activate', () => openMain())
  if (process.env['ENGCLAW_SMOKE']) runSmoke(startUtility())
  const voiceChoice = {
    voice: () => store.settings.get().practiceVoice,
    bundledVoices: join(resources, 'voices'),
  }
  registerTtsHandlers(
    inference,
    models,
    () => store.settings.get().learningLanguage,
    chineseDictionary,
    voiceChoice,
  )
  registerInferenceHandlers(
    inference,
    models,
    store.videos,
    () => store.settings.get().learningLanguage,
    {
      vad: join(resources, 'vad', 'silero_vad_16k_op15.onnx'),
      pitch: join(resources, 'pitch', 'swiftf0.onnx'),
    },
    voiceChoice,
  )
  registerLocalApi({
    llm: providerConfig,
    client: inference,
    models,
    learningLanguage: () => store.settings.get().learningLanguage,
    bundled: {
      vad: join(resources, 'vad', 'silero_vad_16k_op15.onnx'),
      pitch: join(resources, 'pitch', 'swiftf0.onnx'),
    },
    voice: voiceChoice,
    // Never shown. Throttled, a hidden window would drop the first words of a take.
    createRecorderWindow: () =>
      createAppWindow('/local-api-mic', {
        show: false,
        width: 320,
        height: 240,
        skipTaskbar: true,
        webPreferences: { backgroundThrottling: false },
      }),
  })
  if (!process.env['ENGCLAW_SMOKE']) startAutoUpdate(() => store.settings.get().checkForUpdates)
})

app.on('window-all-closed', () => {
  if (!quickAccess?.keepsRunning) app.quit()
})
