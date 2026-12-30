// Wires the Local API into the app. Nothing listens until it is started.
import { rmSync, writeFileSync } from 'node:fs'
import { app, BrowserWindow, net, systemPreferences } from 'electron'
import { IPC, type LocalApiActivity } from '@engclaw/ipc-contract'
import { handle } from '../ipc'
import type { ProviderConfig } from '../llm/provider'
import { chat } from './chat'
import { LocalApiMicrophone } from './microphone'
import { localSpeech, type SpeechDeps } from './speech'
import { LocalApiError, startLocalServer, type LocalServer } from './server'

export interface LocalApiHost extends SpeechDeps {
  createRecorderWindow: () => BrowserWindow
  /** The provider the AI features use now; null when none is set up. */
  llm: () => ProviderConfig | null
}

export interface LocalApi {
  /** Starts listening, or returns the running server. ENGC-352 hands port and token to the app it starts. */
  start(): Promise<LocalServer>
  stop(): Promise<void>
}

const IDLE: LocalApiActivity = { connected: false, mic: false, ai: false }

const microphoneAccess = (): string =>
  process.platform === 'linux' ? 'unknown' : systemPreferences.getMediaAccessStatus('microphone')

export function registerLocalApi(host: LocalApiHost): LocalApi {
  const mic = new LocalApiMicrophone(host.createRecorderWindow)
  const speech = localSpeech(host)
  let server: Promise<LocalServer> | null = null
  let activity = IDLE

  const show = (next: LocalApiActivity): void => {
    activity = next
    // Loading the recorder takes seconds: do it when an app connects, not at its first push to talk.
    if (next.connected) void mic.open().catch((e) => console.error('[local-api]', e))
    for (const win of BrowserWindow.getAllWindows())
      if (!mic.owns(win.webContents.id)) win.webContents.send(IPC.localApiActivityChanged, next)
  }

  async function checkCanRecord(): Promise<void> {
    await speech.requireTranscription()
    if (process.platform === 'darwin' && !(await systemPreferences.askForMediaAccess('microphone')))
      throw new LocalApiError(403, 'MIC_DENIED', 'Engclaw may not use the microphone')
    if (microphoneAccess() === 'denied')
      throw new LocalApiError(403, 'MIC_DENIED', 'Engclaw may not use the microphone')
  }

  const api: LocalApi = {
    start() {
      server ??= startLocalServer({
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
          phonemize: speech.phonemize,
          speak: speech.speak,
          chat: (body) => chat(body, { llm: host.llm, fetch: (url, init) => net.fetch(url, init) }),
        },
        onActivity: show,
        onError: (e) => console.error('[local-api]', e),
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

  handle(IPC.localApiActivityGet, () => activity)
  handle(IPC.localApiMicReady, (_req, event) => {
    if (mic.owns(event.sender.id)) mic.onReady()
    return null
  })
  handle(IPC.localApiMicReply, (reply, event) => {
    if (mic.owns(event.sender.id)) mic.onReply(reply)
    return null
  })

  // Until Engclaw can start a client itself (ENGC-352), an unpackaged run can be asked to listen and
  // write where, for trying a client against it.
  const file = !app.isPackaged && process.env['ENGCLAW_LOCAL_API_FILE']
  if (file)
    void api
      .start()
      .then(({ port, token }) => {
        // A mode applies only to a new file, so replace one left by an earlier run.
        rmSync(file, { force: true })
        writeFileSync(file, JSON.stringify({ port, token }), { mode: 0o600, flag: 'wx' })
        console.log(`[local-api] listening on 127.0.0.1:${port}`)
      })
      .catch((e) => console.error('[local-api]', e))

  return api
}
