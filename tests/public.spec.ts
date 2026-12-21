import { test, expect } from '@playwright/test'
import type { Site } from '../src/types'

test('Варианты покрытия, смена кадра, просмотр и возврат', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Тёплый песок', exact: true }).click()
  await expect(page.locator('.slide-label a')).toHaveText('Тёплый песок')
  await page.getByLabel('Рассмотреть фактуру').click()
  const viewer = page.getByRole('dialog')
  await expect(viewer).toBeVisible()
  const caption = viewer.locator('.pswp__caption')
  const initial = await caption.innerText()
  await expect(viewer).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(caption).not.toHaveText(initial)
  await viewer.getByLabel('Изменить масштаб').click()
  await expect(viewer).toHaveClass(/pswp--zoomed-in/)
  await page.keyboard.press('Escape')
  await expect(viewer).toHaveCount(0)
  await page.getByText('Смотреть работы').click()
  await page.getByRole('button', { name: /Графика/ }).click()
  await expect(page.getByRole('article').first()).toContainText('Графика')
})
test('Заявка на конкретную услугу и сохранение ввода при ошибке', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/services/dekorativnaya-shtukaturka')
  await page.getByText('Оставить заявку').click()
  await expect(page.locator('select option:checked')).toHaveText('Декоративная штукатурка')
  await page.getByPlaceholder('Ваше имя').fill('Контрольный запрос')
  await page.getByPlaceholder('+375 (__) ___-__-__').fill('+375 (29) 000-01-44')
  await page.getByRole('checkbox').check()
  const submit = page.getByText('Отправить заявку')
  await page.route('**/api/public/leads', (route) => route.abort(), { times: 1 })
  await submit.click()
  await expect(page.getByRole('alert')).toContainText('Не удалось подтвердить')
  await expect(page.getByPlaceholder('Ваше имя')).toHaveValue('Контрольный запрос')
  await submit.click()
  await expect(page.getByRole('status')).toContainText(/Заявка № \d+ принята/)
})
test('Мобильная навигация и модерация', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 720 })
  await page.goto('/')
  await page.getByLabel('Открыть меню').click()
  await page.getByRole('link', { name: 'Отзывы' }).click()
  const body = 'Проверка очереди ' + Date.now()
  await page.getByPlaceholder('Ваше имя').fill('Проверка')
  await page.locator('textarea').fill(body)
  await page.getByRole('checkbox').check()
  await page.getByText('Отправить отзыв').click()
  await expect(page.getByRole('status')).toContainText('модерацию')
  await page.reload()
  await expect(page.getByText(body)).toHaveCount(0)
})
test('Содержимое страниц доступно без JavaScript', async ({ request }) => {
  const site: Site = await (await request.get('/api/public')).json()
  const sitemap = await (await request.get('/sitemap.xml')).text()
  for (const path of ['/admin', '/master', '/login']) {
    expect(sitemap).not.toContain(path)
    expect(await (await request.get(path)).text()).toContain('noindex')
  }
  for (const p of site.projects) {
    const path = '/portfolio/' + p.slug
    expect(sitemap).toContain(path)
    const source = await (await request.get(path)).text()
    expect(source).toContain('<h1>' + p.title + '</h1>')
    expect(source).toContain('rel="canonical"')
    expect(source).toContain('application/ld+json')
    expect(source).toContain('property="og:image"')
  }
  expect((await request.get('/invalid-link')).status()).toBe(404)
  expect(await (await request.get('/robots.txt')).text()).toContain('Disallow: /')
})
test('Мобильные, планшетные и широкие страницы без переполнения и ошибок изображений', async ({
  page,
  request,
}) => {
  test.setTimeout(150000)
  const site: Site = await (await request.get('/api/public')).json()
  const urls = [
    '/',
    '/services',
    '/portfolio',
    '/contacts',
    '/reviews',
    '/privacy',
    ...site.projects.map((p) => '/portfolio/' + p.slug),
    ...site.services.map((s) => '/services/' + s.slug),
  ]
  const errors: string[] = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 120))
  })
  for (const width of [320, 390, 820, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    for (const path of urls) {
      const response = await page.goto(path)
      expect(response?.status()).toBe(200)
      const failures = await page.evaluate(async () => {
        await document.fonts.ready
        await Promise.all(
          [...document.images].map((img) => {
            img.loading = 'eager'
            return img.decode().catch(() => null)
          }),
        )
        const problems = [...document.images]
          .filter((el) => !el.naturalWidth || !el.hasAttribute('alt'))
          .map((el) => el.src)
        if (document.body.scrollWidth > innerWidth) problems.push('overflow ' + document.body.scrollWidth)
        if (document.querySelectorAll('h1').length !== 1) problems.push('h1')
        return problems
      })
      expect(failures, width + ' ' + path).toEqual([])
    }
  }
  expect(errors).toEqual([])
})
