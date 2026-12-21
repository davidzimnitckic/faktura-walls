import { test, expect } from '@playwright/test'

test('Печать ведёт к мастеру, а список услуг меняет подпись и открывает выбранную услугу', async ({
  page,
}) => {
  await page.goto('/')
  const seal = page.getByRole('link', { name: 'Узнать о мастере' })
  await seal.click()
  await expect(page.locator('#about h2')).toBeInViewport()
  const notes = page.locator('.service-notes')
  const second = notes.locator('details').nth(1)
  await second.locator('summary').focus()
  await page.keyboard.press('Enter')
  await expect(second).toHaveAttribute('open', '')
  await expect(notes.locator('details[open]')).toHaveCount(1)
  await expect(page.locator('.service-print figcaption span')).toHaveText(/^02 \/ 0\d$/)
  const title = await second.locator('h3').innerText()
  await second.getByRole('link', { name: 'Подробнее об услуге' }).click()
  await expect(page.locator('h1')).toHaveText(title)
})

test('Услуги на телефоне открываются по одной, внизу страницы есть возврат к началу', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  const last = page.locator('.service-notes details').last()
  await last.locator('summary').click()
  await expect(last.locator('.service-note')).toBeVisible()
  await expect(last.locator('.note-print img')).toBeVisible()
  await expect(page.locator('.service-notes details[open]')).toHaveCount(1)
  await page.getByLabel('Наверх', { exact: true }).click()
  await expect(page.locator('.hero h1')).toBeInViewport()
})
