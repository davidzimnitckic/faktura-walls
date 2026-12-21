import { afterEach, describe, it, expect } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Hero, Portfolio } from '../src/Gallery'
import { RequestForm } from '../src/Forms'
import { safeJson, featured, cover } from '../src/catalog'
import { render as ssr } from '../src/ssr'
import type { Site } from '../src/types'
import projects from '../data/projects.json'
import services from '../data/services.json'
import categories from '../data/categories.json'
import settings from '../data/settings.json'

const site = { projects, services, categories, settings, reviews: [] } as Site
afterEach(cleanup)
describe('Каталог', () => {
  it('показывает фактуры и переключает обложку в обе стороны', () => {
    render(<Hero site={site} />)
    const items = featured(site)
    expect(screen.getByText(items[0].title)).toBeTruthy()
    fireEvent.click(screen.getByLabelText('Предыдущая фотография'))
    expect(screen.getByText(items.at(-1)!.title)).toBeTruthy()
    fireEvent.click(screen.getByLabelText('Следующая фотография'))
    expect(screen.getByAltText(cover(items[0])!.alt)).toBeTruthy()
  })
  it('фильтрует проекты', () => {
    render(<Portfolio site={site} />)
    fireEvent.click(screen.getByRole('button', { name: /В интерьере/ }))
    expect(screen.getAllByRole('article')).toHaveLength(
      projects.filter((p) => p.category_id === categories[0].id).length,
    )
  })
  it('проверяет согласие и телефон перед отправкой', async () => {
    render(<RequestForm site={site} />)
    fireEvent.click(screen.getByText('Отправить заявку'))
    expect(await screen.findByText('Проверьте номер телефона')).toBeTruthy()
    expect(screen.getByText('Для отправки нужно ваше согласие')).toBeTruthy()
  })
  it('экранирует данные для серверного HTML', () => {
    const input = { a: '</script><div>&' }
    const serialized = safeJson(input)
    expect(serialized).not.toContain('<')
    expect(JSON.parse(serialized)).toEqual(input)
  })
  it('отдаёт индексируемые страницы только в режиме публикации', () => {
    const siteUrl = 'https://example.test'
    const content = ssr('/services/' + services[0].slug, site, siteUrl, true)
    expect(content.html).toContain(services[0].short_description)
    expect(content.head).toContain('BreadcrumbList')
    expect(content.head).toContain('"@type":"Service"')
    expect(content.head).not.toContain('noindex')
    for (const path of ['/login', '/admin', '/master/leads', '/forgot-password', '/reset-password']) {
      const page = ssr(path, site, siteUrl, true)
      expect(page.head).toContain('noindex')
      expect(page.data).toBe('null')
    }
    expect(ssr('/portfolio/does-not-exist', site, siteUrl, true).status).toBe(404)
    expect(ssr('/', site, siteUrl, false).head).toContain('noindex')
  })
})
