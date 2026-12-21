import { chromium } from 'playwright'
import { existsSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const root = 'http://127.0.0.1:5173/'
const folder = 'docs/preview'
await mkdir(folder, { recursive: true })
const browser = await chromium.launch({
  channel: existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe') ? 'chrome' : undefined,
})
try {
  const measurements = []
  for (const [width, height, deviceScaleFactor] of [
    [1440, 940, 1],
    [390, 844, 2],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height },
      deviceScaleFactor,
      hasTouch: width < 600,
      isMobile: width < 600,
    })
    const errors = []
    page.on('pageerror', (err) => errors.push(err.message))
    await page.addInitScript(() => {
      window.metrics = { lcp: 0, cls: 0, interaction: 0 }
      for (const type of ['largest-contentful-paint', 'layout-shift', 'event']) {
        new PerformanceObserver((list) => {
          for (const e of list.getEntries()) {
            if (type === 'largest-contentful-paint') window.metrics.lcp = Math.round(e.startTime)
            if (type === 'layout-shift' && !e.hadRecentInput) window.metrics.cls += e.value
            if (type === 'event' && e.interactionId)
              window.metrics.interaction = Math.max(window.metrics.interaction, e.duration)
          }
        }).observe({ type, buffered: true, durationThreshold: 16 })
      }
    })
    await page.goto(root)
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(2100)
    assert.equal(await page.locator('.hero-art img').evaluate((el) => el.naturalWidth > 0), true)
    await page.screenshot({ path: folder + '/home-' + width + '.png' })
    if (width < 600) {
      await page.getByLabel('Открыть меню').click()
      await page.waitForTimeout(1450)
      await page.screenshot({ path: folder + '/menu-' + width + '.png' })
      await page.getByRole('button', { name: 'Вечерняя тема' }).click()
      await page.waitForTimeout(800)
      await page.keyboard.press('Escape')
      await page.waitForTimeout(420)
    } else {
      await page.getByRole('button', { name: 'Вечерняя тема' }).click()
      await page.mouse.move(1, 1)
      await page.waitForTimeout(850)
    }
    await page.screenshot({ path: folder + '/evening-' + width + '.png' })
    if (width < 600) await page.getByLabel('Открыть меню').click()
    await page.getByRole('button', { name: 'Дневная тема' }).click()
    await page.waitForTimeout(850)
    if (width < 600) await page.keyboard.press('Escape')
    await page.getByLabel('Следующая фотография').click()
    await page.waitForTimeout(1150)
    assert.equal((await page.locator('.slide-label a').innerText()).trim(), 'Тёплый песок')
    const result = await page.evaluate(() => ({
      ...window.metrics,
      cls: Number(window.metrics.cls.toFixed(4)),
    }))
    measurements.push({ width, height, deviceScaleFactor, ...result })
    await page.locator('.steps').evaluate((el) => el.scrollIntoView({ behavior: 'instant' }))
    await page.waitForTimeout(1700)
    await page.locator('.steps').screenshot({ path: folder + '/steps-' + width + '.png' })
    await page.goto(root + 'portfolio')
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(950)
    await page.screenshot({ path: folder + '/portfolio-' + width + '.jpg', quality: 94 })
    await page.close()
    assert.deepEqual(errors, [])
  }
  console.log(measurements)
  await writeFile(folder + '/local-metrics.json', JSON.stringify(measurements, null, 2))
} finally {
  await browser.close()
}
