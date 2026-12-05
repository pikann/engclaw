import type { Page } from '@playwright/test'

/** Where the small window is drawn on the stage, in CSS px. */
export const QUICK_AT = { x: 600, y: 90, width: 420, height: 560 }
const FLOAT_SIZE = 48
const FLOAT_Y = 330

/**
 * Quick access lives in windows of its own, over other apps, which a screenshot of one window
 * cannot show. So the main window is turned into a stage: a drawn look-alike of a mail app, with
 * live screenshots of the real floating button and quick window placed over it.
 */
export async function installDesktop(page: Page): Promise<void> {
  await page.evaluate(
    ({ quick, size, floatY }) => {
      const stage = document.createElement('div')
      stage.id = 'stage'
      stage.style.cssText =
        'position:fixed;inset:0;z-index:2147483000;background:linear-gradient(135deg,#8fa9c4,#5d7894);' +
        'font:15px system-ui,sans-serif;color:#1f2933'
      stage.innerHTML = `
<div style="position:absolute;left:40px;top:44px;width:760px;height:640px;background:#fff;border-radius:12px;box-shadow:0 18px 50px rgba(0,0,0,.25);overflow:hidden">
  <div style="height:40px;background:#eceff3;display:flex;align-items:center;gap:8px;padding:0 16px">
    <i style="width:12px;height:12px;border-radius:50%;background:#ff5f57"></i><i style="width:12px;height:12px;border-radius:50%;background:#febc2e"></i><i style="width:12px;height:12px;border-radius:50%;background:#28c840"></i>
    <b style="margin-left:12px;font-weight:600">Mail — New message</b>
  </div>
  <div style="padding:0 28px">
    <div style="padding:16px 0;border-bottom:1px solid #e4e7eb"><span style="color:#7b8794">To:</span> Alex (manager)</div>
    <div style="padding:16px 0;border-bottom:1px solid #e4e7eb"><span style="color:#7b8794">Subject:</span> Weekly report</div>
    <div style="padding:20px 0;line-height:1.8">Hi Alex,<br><br><span id="stage-body"></span><span style="display:inline-block;width:1px;height:18px;background:#1f2933;vertical-align:-3px"></span></div>
  </div>
</div>
<img id="stage-float" alt="" style="position:absolute;right:0;top:${floatY}px;width:${size}px;height:${size}px">
<img id="stage-quick" alt="" style="position:absolute;left:${quick.x}px;top:${quick.y}px;width:${quick.width}px;height:${quick.height}px;border-radius:12px;box-shadow:0 24px 60px rgba(0,0,0,.4);display:none">`
      document.body.appendChild(stage)
    },
    { quick: QUICK_AT, size: FLOAT_SIZE, floatY: FLOAT_Y },
  )
}

/** Copies what a small window shows right now onto the stage. */
export async function mirror(
  stage: Page,
  id: 'stage-float' | 'stage-quick',
  from: Page,
): Promise<void> {
  const shot = await from.screenshot({ type: 'png', omitBackground: true, scale: 'css' })
  await stage.evaluate(
    async ({ id, src }) => {
      const img = document.getElementById(id) as HTMLImageElement
      img.src = src
      await img.decode()
    },
    { id, src: `data:image/png;base64,${shot.toString('base64')}` },
  )
}

export const floatCenter = (page: Page) =>
  page.evaluate(({ size, y }) => ({ x: innerWidth - size / 2, y: y + size / 2 }), {
    size: FLOAT_SIZE,
    y: FLOAT_Y,
  })
