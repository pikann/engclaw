import { AutoStop } from './auto-stop'
import { MAX_CLIP_SECONDS } from './clip'
import { builtInInsteadOfBluetooth } from './devices'
import { resampleLinear, TARGET_SAMPLE_RATE } from './resample'
import workletUrl from './recorder.worklet.ts?worker&url'

/** How long start() waits for sound before recording anyway, as with a muted microphone. */
const WARM_UP_TIMEOUT_MS = 4000

export interface RecorderOptions {
  deviceId?: string
  /** Stop on ~2 s of silence after speech (default true). */
  silenceAutoStop?: boolean
  onTick?: (seconds: number) => void
  /** RMS of the latest frame (0..1). */
  onLevel?: (rms: number) => void
  /** Fired when recording ends on its own (silence or max length); call stop() to collect. */
  onAutoStop?: (reason: 'silence' | 'max') => void
}

export interface Recording {
  /** 16 kHz mono float PCM. */
  samples: Float32Array
  sampleRate: typeof TARGET_SAMPLE_RATE
  seconds: number
}

export class Recorder {
  private ctx?: AudioContext
  private stream?: MediaStream
  private node?: AudioWorkletNode
  private chunks: Float32Array[] = []
  private total = 0
  private autoStop?: AutoStop
  private stopped = false
  private markLive?: () => void

  constructor(private readonly opts: RecorderOptions = {}) {}

  /**
   * Resolves once the microphone delivers audio, which can be seconds after it opens: until then
   * it sends nothing or digital silence, and words spoken then are lost.
   * Throws the underlying getUserMedia error; classify it with classifyMicError.
   */
  async start(): Promise<void> {
    const deviceId = this.opts.deviceId ?? (await builtInInsteadOfBluetooth())
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: deviceId ? { exact: deviceId } : undefined,
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
      },
    })
    // stop() may have run while we were waiting, before there was anything to release.
    if (this.stopped) return this.stream.getTracks().forEach((t) => t.stop())
    const ctx = new AudioContext()
    this.ctx = ctx
    await ctx.audioWorklet.addModule(workletUrl)
    if (this.stopped) return
    const src = ctx.createMediaStreamSource(this.stream)
    const node = new AudioWorkletNode(ctx, 'recorder', { numberOfOutputs: 0 })
    this.node = node
    if (this.opts.silenceAutoStop !== false)
      this.autoStop = new AutoStop({
        sampleRate: ctx.sampleRate,
        vad: (req) => window.engclaw.inference.vad(req),
        onStop: () => this.opts.onAutoStop?.('silence'),
      })
    const live = new Promise<void>((resolve) => {
      const markLive = (): void => {
        this.markLive = undefined
        clearTimeout(timeout)
        resolve()
      }
      // Calling it from the timeout too keeps the silence that follows: a muted take is still a take.
      const timeout = setTimeout(markLive, WARM_UP_TIMEOUT_MS)
      this.markLive = markLive
    })
    node.port.onmessage = (e: MessageEvent<Float32Array>) => this.onFrame(e.data, ctx.sampleRate)
    src.connect(node)
    await live
  }

  private onFrame(frame: Float32Array, rate: number): void {
    if (this.stopped) return
    if (this.markLive) {
      // Leading all-zero frames are the device warming up, not part of the take.
      if (!frame.some((x) => x !== 0)) return
      this.markLive()
    }
    this.chunks.push(frame)
    this.total += frame.length
    this.opts.onTick?.(this.total / rate)
    if (this.opts.onLevel) {
      let sum = 0
      for (const x of frame) sum += x * x
      this.opts.onLevel(Math.sqrt(sum / (frame.length || 1)))
    }
    if (this.total / rate >= MAX_CLIP_SECONDS) this.opts.onAutoStop?.('max')
    else this.autoStop?.push(frame)
  }

  async stop(): Promise<Recording> {
    this.stopped = true
    this.markLive?.()
    this.autoStop?.close()
    const rate = this.ctx?.sampleRate ?? TARGET_SAMPLE_RATE
    this.node?.disconnect()
    this.stream?.getTracks().forEach((t) => t.stop())
    await this.ctx?.close()
    const all = new Float32Array(this.total)
    let off = 0
    for (const c of this.chunks) {
      all.set(c, off)
      off += c.length
    }
    const samples = resampleLinear(all, rate, TARGET_SAMPLE_RATE)
    return { samples, sampleRate: TARGET_SAMPLE_RATE, seconds: samples.length / TARGET_SAMPLE_RATE }
  }
}
