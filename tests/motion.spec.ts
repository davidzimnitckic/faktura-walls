import { test, expect } from '@playwright/test'

test('Предыдущая фактура видна до загрузки новой и доступна при возврате', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 940 })
  await page.goto('/')
  const frame = page.locator('.hero-art .frame')
  await expect(frame.locator('img')).toHaveAttribute('src', '/media/svetlyy-relef.webp')
  let release!: () => void
  const pause = new Promise<void>((done) => {
    release = done
  })
  await page.route(/\/media\/teplyy-pesok(-sm)?\.webp(\?w=\d+)?$/, async (route) => {
    await pause
    await route.continue()
  })
  const next = page.getByLabel('Следующая фотография')
  await next.click()
  try {
    await expect(frame).toHaveCount(2)
    await expect(frame.first()).toBeVisible()
    await expect(frame.last()).toBeHidden()
  } finally {
    release()
  }
  await expect(frame.last()).toBeVisible()
  await expect(frame.last().locator('img')).toHaveAttribute('src', '/media/teplyy-pesok.webp')
  await page.getByLabel('Предыдущая фотография').click()
  await expect(frame.last().locator('img')).toHaveAttribute('src', '/media/svetlyy-relef.webp')
  await expect(frame.last()).toBeVisible()
  await expect(page.locator('.index b')).toHaveText('01')
})

test('Переход в работу и обратно сохраняет выбранную категорию', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 940 })
  await page.addInitScript(() => {
    window.addEventListener('pagereveal', (event) => {
      event.viewTransition?.ready.then(
        () => {
          if (
            document
              .getAnimations()
              .some(
                (animation) =>
                  (animation.effect as KeyframeEffect | null)?.pseudoElement ===
                  '::view-transition-group(surface)',
              )
          ) {
            sessionStorage.setItem('preview:' + location.pathname, 'yes')
          }
        },
        () => {},
      )
    })
  })
  await page.goto('/portfolio')
  const category = page.getByRole('button', { name: /Графика/ })
  await category.click()
  const first = page.locator('.work-image > a').first()
  const project = await first.getAttribute('href')
  const hasTransitions = await page.evaluate(
    () => 'onpagereveal' in window && CSS.supports('view-transition-name: surface'),
  )
  await first.hover()
  await expect(first).toHaveCSS('cursor', 'pointer')
  await expect(page.getByText('Смотреть', { exact: true })).toHaveCount(0)
  const zoom = page.locator('.work-image .photo-zoom').first()
  await expect(zoom).toHaveCSS('opacity', '1')
  await expect(zoom.locator('svg')).toHaveCSS('width', '16px')
  await first.click()
  await expect(page).toHaveURL(project!)
  await expect(page.locator('.photo-open').first()).toBeVisible()
  if (hasTransitions)
    await expect
      .poll(() => page.evaluate(() => sessionStorage.getItem('preview:' + location.pathname)))
      .toBe('yes')
  await page.goBack()
  await expect(category).toHaveAttribute('aria-pressed', 'true')
  await expect(first).toHaveAttribute('href', project!)
  if (hasTransitions)
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem('preview:/portfolio'))).toBe('yes')
  await page.reload()
  await expect(category).toHaveAttribute('aria-pressed', 'true')
})

test('При ограничении движения остаются нативная прокрутка и управление с клавиатуры', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('html')).toHaveClass(/lenis/)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(page.locator('html')).not.toHaveClass(/lenis/)
  await expect(page.locator('html')).toHaveCSS('scroll-behavior', 'auto')
  await expect(page.locator('.hero-art')).toHaveCSS('animation-name', 'none')
  await page.locator('.samples button').nth(1).focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('.slide-label a')).toHaveText('Тёплый песок')
  await expect(page.locator('.frame').last()).toBeVisible()
  await page.locator('.explore').click()
  await expect(page.locator('#works h2')).toBeInViewport()
  await expect(page.locator('.studio-header')).toBeInViewport()
  await expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0)
})

test('Мобильное меню возвращает фокус и открывает нужное место страницы', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 720 })
  await page.goto('/')
  const menu = page.locator('.burger')
  await menu.click()
  await expect(page.locator('#navigation a').first()).toBeFocused()
  await expect(page.locator('main')).toHaveAttribute('inert', '')
  await page.keyboard.press('Escape')
  await expect(menu).toBeFocused()
  await expect(page.locator('main')).not.toHaveAttribute('inert')
  await menu.click()
  await page.locator('#navigation a[href="/#about"]').click()
  await expect(page.locator('#about')).toBeInViewport()
  await expect(menu).toHaveAttribute('aria-expanded', 'false')
  await expect(page.locator('html')).not.toHaveClass(/lenis/)
})

test.describe('Сенсорный экран', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  test('Свайп в обе стороны меняет кадр и оставляет пользователя на той же странице', async ({ page }) => {
    await page.goto('/')
    const cdp = await page.context().newCDPSession(page)
    const photo = page.locator('.hero-img')
    await page.evaluate(() => document.fonts.ready)
    await page.locator('.hero-art').evaluate(async (el) => {
      await Promise.all(el.getAnimations().map((anim) => anim.finished))
    })
    await expect(photo).toBeInViewport()
    const box = (await photo.boundingBox())!
    const y = Math.round(box.y + box.height * 0.42)
    for (const direction of [-1, 1]) {
      const start = direction < 0 ? 340 : 50
      for (let i = 0; i <= 10; i++) {
        // Space touch samples at the display rate so Chrome does not interpret them as a flick.
        await page.evaluate(() => new Promise(requestAnimationFrame))
        await cdp.send('Input.dispatchTouchEvent', {
          type: i === 0 ? 'touchStart' : 'touchMove',
          touchPoints: [{ x: start + i * direction * 26, y }],
        })
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await expect(page.locator('.slide-label .index b')).toHaveText(direction < 0 ? '02' : '01')
      const current = page.locator('.hero-art .frame').last()
      await expect(current).toBeVisible()
      await current.evaluate(async (frame) => {
        await Promise.all(frame.getAnimations({ subtree: true }).map((animation) => animation.finished))
      })
      await expect(page).toHaveURL('/')
    }
    await page.touchscreen.tap(Math.round(box.x + box.width / 2), y)
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.getByRole('button', { name: 'Закрыть', exact: true }).tap()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })
})

test('Подсветка, движение кнопки и индикатор чтения реагируют на действия посетителя', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 940 })
  await page.goto('/')
  const hero = page.locator('.atelier-hero')
  await expect(page.locator('html')).toHaveClass(/lenis/)
  await expect
    .poll(() => hero.evaluate((el) => getComputedStyle(el, '::after').animationName))
    .toBe('branch-sway')
  const cta = page.locator('.actions .solid')
  await cta.hover({ position: { x: 18, y: 21 } })
  await expect.poll(() => cta.evaluate((e) => parseFloat(e.style.translate))).toBeLessThan(-2)
  await page.mouse.move(10, 300)
  await expect(cta).toHaveCSS('translate', 'none')
  await page.locator('.steps').evaluate((el) => el.scrollIntoView({ behavior: 'instant' }))
  await expect(page.locator('.foldout li.in-view')).toHaveCount(4)
  const progress = page.locator('.reading-line')
  const fraction = () => progress.evaluate((el) => el.getBoundingClientRect().width / innerWidth)
  await expect.poll(fraction).toBeGreaterThan(0.5)
  await page.evaluate(() =>
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }),
  )
  await expect.poll(fraction).toBeCloseTo(1, 2)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect.poll(() => hero.evaluate((el) => getComputedStyle(el, '::after').animationName)).toBe('none')
  await expect(page.locator('.foldout li').first()).toHaveCSS('animation-name', 'none')
})
