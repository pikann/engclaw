// Wires the Local Game API into the app. Nothing listens until the game is started.
import { rmSync, writeFileSync } from 'node:fs'
import { app, BrowserWindow, systemPreferences } from 'electron'
import { IPC, type GameActivity } from '@engclaw/ipc-contract'
import { handle } from '../ipc'
import { GameMicrophone } from './microphone'
import { gameSpeech, type SpeechDeps } from './speech'
import { GameApiError, startGameServer, type GameServer } from './server'

export interface GameApiHost extends SpeechDeps {
  createRecorderWindow: () => BrowserWindow
}

export interface GameApi {
  /** Starts listening, or returns the running server. ENGC-352 hands port and token to the game. */
  start(): Promise<GameServer>
  stop(): Promise<void>
}

const IDLE: GameActivity = { connected: false, mic: false, ai: false }

const microphoneAccess = (): string =>
  process.platform === 'linux' ? 'unknown' : systemPreferences.getMediaAccessStatus('microphone')

export function registerGameApi(host: GameApiHost): GameApi {
  const mic = new GameMicrophone(host.createRecorderWindow)
  const speech = gameSpeech(host)
  let server: Promise<GameServer> | null = null
  let activity = IDLE

  const show = (next: GameActivity): void => {
    activity = next
    // Loading the recorder takes seconds: do it when the game connects, not at its first push to talk.
    if (next.connected) void mic.open().catch((e) => console.error('[game-api]', e))
    for (const win of BrowserWindow.getAllWindows())
      if (!mic.owns(win.webContents.id)) win.webContents.send(IPC.gameActivityChanged, next)
  }

  async function checkCanRecord(): Promise<void> {
    await speech.requireTranscription()
    if (process.platform === 'darwin' && !(await systemPreferences.askForMediaAccess('microphone')))
      throw new GameApiError(403, 'MIC_DENIED', 'Engclaw may not use the microphone')
    if (microphoneAccess() === 'denied')
      throw new GameApiError(403, 'MIC_DENIED', 'Engclaw may not use the microphone')
  }

  const api: GameApi = {
    start() {
      server ??= startGameServer({
        backend: {
          status: async () => ({
            version: app.getVersion(),
            language: host.learningLanguage(),
            models: await speech.models(),
            microphone: microphoneAccess(),
          }),
          checkCanRecord,
          startRecording: () => mic.start(),
          stopRecording: () => mic.stop(),
          cancelRecording: () => mic.cancel(),
          transcribe: speech.transcribe,
          score: speech.score,
          speak: speech.speak,
        },
        onActivity: show,
        onError: (e) => console.error('[game-api]', e),
      }).catch((e) => {
        server = null
        throw e
      })
      return server
    },
    async stop() {
      const running = server
      server = null
      await (await running)?.close()
      mic.close()
    },
  }

  handle(IPC.gameActivityGet, () => activity)
  handle(IPC.gameMicReady, (_req, event) => {
    if (mic.owns(event.sender.id)) mic.onReady()
    return null
  })
  handle(IPC.gameMicReply, (reply, event) => {
    if (mic.owns(event.sender.id)) mic.onReply(reply)
    return null
  })

  // Until the app can start the game itself (ENGC-352), an unpackaged run can be asked to listen and
  // write where, for trying a game build against it.
  const file = !app.isPackaged && process.env['ENGCLAW_GAME_API_FILE']
  if (file)
    void api
      .start()
      .then(({ port, token }) => {
        // A mode applies only to a new file, so replace one left by an earlier run.
        rmSync(file, { force: true })
        writeFileSync(file, JSON.stringify({ port, token }), { mode: 0o600, flag: 'wx' })
        console.log(`[game-api] listening on 127.0.0.1:${port}`)
      })
      .catch((e) => console.error('[game-api]', e))

  return api
}
