// The game's microphone: a window of the app that is never shown records for it, with the same
// recorder as practice, so there is one microphone permission and one behaviour.
import type { BrowserWindow } from 'electron'
import { IPC, type GameMicCommand, type GameMicReply } from '@engclaw/ipc-contract'
import { GameApiError } from './server'

const TIMEOUT_MS = 10_000

const ERRORS = {
  denied: [403, 'MIC_DENIED', 'Engclaw may not use the microphone'],
  'not-found': [409, 'MIC_MISSING', 'no microphone was found'],
  busy: [409, 'MIC_BUSY', 'the microphone is in use by another app'],
  failed: [500, 'MIC_FAILED', 'the microphone could not be used'],
} as const

export class GameMicrophone {
  private window: BrowserWindow | null = null
  private ready: Promise<BrowserWindow> | null = null
  private markReady: (() => void) | null = null
  private next = 0
  private readonly waiting = new Map<number, (reply: GameMicReply) => void>()

  constructor(private readonly createWindow: () => BrowserWindow) {}

  /** Opens the recording window ahead of the first push to talk. */
  open(): Promise<BrowserWindow> {
    this.ready ??= new Promise<BrowserWindow>((resolve, reject) => {
      const win = this.createWindow()
      this.window = win
      const timer = setTimeout(() => {
        this.close()
        reject(new GameApiError(500, 'MIC_FAILED', 'the recorder did not start'))
      }, TIMEOUT_MS)
      this.markReady = () => {
        clearTimeout(timer)
        resolve(win)
      }
      win.on('closed', () => {
        clearTimeout(timer)
        this.window = null
        this.ready = null
      })
    })
    return this.ready
  }

  /** From the recording window, once it listens for commands. */
  onReady(): void {
    this.markReady?.()
  }

  onReply(reply: GameMicReply): void {
    this.waiting.get(reply.id)?.(reply)
  }

  owns(contentsId: number): boolean {
    return this.window?.webContents.id === contentsId
  }

  async start(): Promise<void> {
    await this.command('start')
  }

  async stop(): Promise<Float32Array> {
    return (await this.command('stop')) ?? new Float32Array(0)
  }

  cancel(): void {
    this.send({ id: ++this.next, action: 'cancel' })
  }

  close(): void {
    this.ready = null
    this.window?.destroy()
    this.window = null
  }

  private send(command: GameMicCommand): void {
    this.window?.webContents.send(IPC.gameMicCommand, command)
  }

  private async command(action: 'start' | 'stop'): Promise<Float32Array | undefined> {
    await this.open()
    const id = ++this.next
    const reply = await new Promise<GameMicReply>((resolve) => {
      const timer = setTimeout(() => {
        // The window may still open the microphone after this.
        this.cancel()
        resolve({ id, ok: false, error: 'failed' })
      }, TIMEOUT_MS)
      this.waiting.set(id, (r) => {
        clearTimeout(timer)
        resolve(r)
      })
      this.send({ id, action })
    })
    this.waiting.delete(id)
    if (reply.ok) return reply.samples
    const [status, code, message] = ERRORS[reply.error]
    throw new GameApiError(status, code, message)
  }
}
