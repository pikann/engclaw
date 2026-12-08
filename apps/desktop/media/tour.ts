/**
 * Builds the overview video of every feature (`bun run media:tour`): records the README scenes at
 * full resolution, adds a title card, a caption over each feature and a closing card, and writes
 *
 *   docs/media/tour.mp4   1920x1080, to share
 *   docs/media/tour.gif   for the README, which cannot play a video file
 *
 * Needs ffmpeg and an installed Google Chrome (for the cards).
 */
import { chromium } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const DESKTOP = resolve(__dirname, '..')
const MEDIA = resolve(DESKTOP, '../../docs/media')
/** Reuse recordings with ENGCLAW_TOUR_MASTERS=<folder of an earlier run>. */
const reuse = process.env['ENGCLAW_TOUR_MASTERS']
const WORK = mkdtempSync(join(tmpdir(), 'engclaw-tour-'))
const MASTERS = reuse ?? join(WORK, 'masters')

const SIZE = { width: 1920, height: 1080 }
/** Where a recording is placed under its caption. */
const VIDEO = { width: 1322, height: 880, x: 299, y: 176 }
const FPS = 30
const FADE = 0.25

interface Part {
  scene: string
  title: string
  text: string
  /** The part of the recording shown, in seconds, and how much faster than life. */
  from: number
  to: number
  speed: number
}

const PARTS: Part[] = [
  {
    scene: 'practice',
    title: 'Practice',
    text: 'Read a sentence aloud and see which words and sounds to fix',
    from: 1,
    to: 17,
    speed: 1.8,
  },
  {
    scene: 'shadowing',
    title: 'Shadowing',
    text: 'Repeat lines from a YouTube video and get scored',
    from: 1,
    to: 14,
    speed: 1.8,
  },
  {
    scene: 'dictation',
    title: 'Dictation',
    text: 'Type the words you hear in a YouTube video, then check',
    from: 1,
    to: 14,
    speed: 1.8,
  },
  {
    scene: 'game',
    title: 'Pronunciation game',
    text: 'Clear chapters one word at a time and collect stars',
    from: 1,
    to: 15.5,
    speed: 2,
  },
  {
    scene: 'ipa',
    title: 'IPA learning',
    text: 'Meet each English sound, pick it by ear, then say it',
    from: 1,
    to: 17,
    speed: 2,
  },
  {
    scene: 'dictionary',
    title: 'Dictionary',
    text: 'IPA, with the mouth and tongue for each sound',
    from: 0.5,
    to: 10.5,
    speed: 1.7,
  },
  {
    scene: 'dictionaries',
    title: 'Your dictionaries',
    text: 'Download ready-made dictionaries or import your own',
    from: 2,
    to: 14,
    speed: 1.9,
  },
  {
    scene: 'flashcards',
    title: 'Flashcards',
    text: 'Make a set with AI, then say each card and get scored',
    from: 1,
    to: 19,
    speed: 2,
  },
  {
    scene: 'coaching',
    title: 'Converse',
    text: 'Talk with an AI partner and retry unclear sounds · optional, with your AI provider',
    from: 1,
    to: 14,
    speed: 1.8,
  },
  {
    scene: 'grammar',
    title: 'Grammar feedback',
    text: 'See what to fix in what you said, and more natural ways to say it · with your AI provider',
    from: 1,
    to: 15,
    speed: 1.8,
  },
  {
    scene: 'translate',
    title: 'Translate',
    text: 'Pick from several options or have a sentence corrected · with your AI provider',
    from: 2,
    to: 16,
    speed: 2,
  },
  {
    scene: 'analyze',
    title: 'Analyze',
    text: 'Break a sentence down: grammar, idioms, phrasal verbs and words · with your AI provider',
    from: 1,
    to: 17,
    speed: 1.9,
  },
  {
    scene: 'quick-translate',
    title: 'Quick translate',
    text: 'A small window over whatever you are doing · with your AI provider',
    from: 1.5,
    to: 15.5,
    speed: 1.8,
  },
]

const icon = `data:image/svg+xml;base64,${readFileSync(join(DESKTOP, 'build/icon.svg')).toString('base64')}`

const html = (body: string) => `<!doctype html><meta charset="utf-8"><style>
  * { margin: 0; box-sizing: border-box }
  body { width: ${SIZE.width}px; height: ${SIZE.height}px; background: #0e2b2c; color: #fff;
    font-family: system-ui, sans-serif; display: flex; flex-direction: column; align-items: center }
  .card { justify-content: center; height: 100%; display: flex; flex-direction: column; align-items: center; gap: 36px }
  .card img { width: 200px; height: 200px }
  h1 { font-size: 120px; letter-spacing: -3px }
  .big { font-size: 56px }
  .soft { font-size: 36px; color: #9fd9d0 }
  .note { font-size: 24px; color: #7fa5a3; margin-top: 40px }
  header { height: ${VIDEO.y}px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px }
  header h2 { font-size: 60px; letter-spacing: -1px }
  header p { font-size: 33px; color: #9fd9d0 }
</style>${body}`

const intro = html(`<div class="card"><img src="${icon}" alt=""><h1>Engclaw</h1>
  <p class="big">Practise English pronunciation, sound by sound</p>
  <p class="soft">Free · Open source · Scores your speech on your own computer</p></div>`)

const outro = html(`<div class="card"><img src="${icon}" alt=""><h1>Try Engclaw</h1>
  <p class="big">Download free at engclaw.org</p>
  <p class="soft">macOS · Windows · Linux &nbsp;|&nbsp; github.com/pikann/engclaw</p>
  <p class="note">Scripted recordings of the real interface; the video player and mail app are drawn stand-ins.</p></div>`)

const ffmpeg = (...args: string[]) =>
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args], { stdio: 'inherit' })

const encode = [
  '-r',
  String(FPS),
  '-c:v',
  'libx264',
  '-preset',
  'slow',
  '-crf',
  '20',
  '-pix_fmt',
  'yuv420p',
  '-an',
]

const fades = (seconds: number) =>
  `fade=t=in:d=${FADE},fade=t=out:st=${(seconds - FADE).toFixed(3)}:d=${FADE}`

async function main() {
  if (!reuse) {
    execFileSync(
      'bunx',
      [
        'playwright',
        'test',
        '-c',
        'playwright.media.config.ts',
        'readme-gifs',
        '-g',
        `^.*(${PARTS.map((p) => p.scene).join('|')})$`,
      ],
      { cwd: DESKTOP, stdio: 'inherit', env: { ...process.env, ENGCLAW_MEDIA_MASTERS: MASTERS } },
    )
  }
  for (const { scene } of PARTS)
    if (!existsSync(join(MASTERS, `${scene}.mp4`))) throw new Error(`no recording of ${scene}`)

  const browser = await chromium.launch({ channel: 'chrome' })
  const page = await browser.newPage({ viewport: SIZE })
  const card = async (name: string, content: string) => {
    const file = join(WORK, `${name}.png`)
    await page.setContent(content, { waitUntil: 'load' })
    await page.screenshot({ path: file })
    return file
  }

  const clips: string[] = []
  const still = async (name: string, content: string, seconds: number) => {
    const out = join(WORK, `${name}.mp4`)
    ffmpeg(
      '-loop',
      '1',
      '-t',
      String(seconds),
      '-i',
      await card(name, content),
      '-vf',
      `fps=${FPS},${fades(seconds)}`,
      ...encode,
      out,
    )
    clips.push(out)
  }

  await still('intro', intro, 3.5)
  for (const part of PARTS) {
    const background = await card(
      part.scene,
      html(`<header><h2>${part.title}</h2><p>${part.text}</p></header>`),
    )
    const seconds = (part.to - part.from) / part.speed
    const out = join(WORK, `part-${part.scene}.mp4`)
    ffmpeg(
      '-loop',
      '1',
      '-i',
      background,
      '-ss',
      String(part.from),
      '-t',
      String(part.to - part.from),
      '-i',
      join(MASTERS, `${part.scene}.mp4`),
      '-filter_complex',
      `[1:v]setpts=(PTS-STARTPTS)/${part.speed},fps=${FPS},scale=${VIDEO.width}:${VIDEO.height}:flags=lanczos[v];` +
        `[0:v][v]overlay=${VIDEO.x}:${VIDEO.y}:eof_action=repeat,${fades(seconds)}`,
      '-t',
      seconds.toFixed(3),
      ...encode,
      out,
    )
    clips.push(out)
  }
  await still('outro', outro, 5)
  await browser.close()

  const list = join(WORK, 'list.txt')
  writeFileSync(list, clips.map((c) => `file '${c}'`).join('\n'))
  mkdirSync(MEDIA, { recursive: true })
  const tour = join(MEDIA, 'tour.mp4')
  ffmpeg('-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', '-movflags', '+faststart', tour)

  ffmpeg(
    '-i',
    tour,
    '-vf',
    'fps=8,scale=880:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96:stats_mode=diff[p];' +
      '[b][p]paletteuse=dither=none:diff_mode=rectangle',
    join(MEDIA, 'tour.gif'),
  )
  console.log(`tour written to ${tour} (recordings in ${MASTERS})`)
}

await main()
