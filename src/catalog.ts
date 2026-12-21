import type { Project, Site } from './types'

export const n2 = (n: number) => String(n).padStart(2, '0')
export const cover = (p?: Project) => p?.images.find((i) => i.id === p.cover_image_id) ?? p?.images[0]
export function featured(site: Site) {
  const withPhotos = site.projects.filter((p) => p.images.length)
  const chosen = withPhotos.filter((p) => p.is_featured)
  return (chosen.length ? chosen : withPhotos).slice(0, 6)
}
export const phonePlaceholder = '+375 (__) ___-__-__'
export const tel = (s: string) => 'tel:' + s.replace(/[^\d+]/g, '')
export const cabinetPath = (s: string) =>
  /^\/(login|forgot-password|reset-password|admin|master)(\/|$)/.test(s)
export const titles: Record<string, string> = {
  '/portfolio': 'Портфолио',
  '/services': 'Услуги',
  '/contacts': 'Контакты',
  '/reviews': 'Отзывы',
  '/privacy': 'Политика обработки персональных данных',
}
export function pageInfo(site: Site, path: string) {
  const s = site.settings
  const p = site.projects.find((item) => '/portfolio/' + item.slug === path)
  const svc = site.services.find((item) => '/services/' + item.slug === path)
  const page = p ?? svc
  const serviceArea = s.city ? ' · ' + s.city : ''
  const privateRoute = cabinetPath(path)
  const exists = !!page || path === '/' || privateRoute || !!titles[path]
  const title =
    page?.seo_title ||
    page?.title ||
    titles[path] ||
    (privateRoute
      ? 'Личный кабинет'
      : path === '/'
        ? (s.seo_title || s.hero_title) + serviceArea
        : 'Страница не найдена')
  const description =
    page?.seo_description ||
    p?.description ||
    svc?.short_description ||
    (
      {
        '/portfolio': s.portfolio_intro,
        '/services':
          'От подготовки поверхности до декоративного покрытия. Выберите услугу и обсудите условия с мастером.',
        '/contacts': 'Свяжитесь с мастером или оставьте заявку на отделку стен.',
        '/reviews': 'Отзывы о работе мастера и форма для вашего отзыва.',
        '/privacy': 'Информация об использовании данных из форм заявок и отзывов.',
      } as Record<string, string>
    )[path] ||
    s.seo_description ||
    s.hero_description
  return {
    title: title + ' — ' + s.brand,
    description,
    photo: cover(p) || svc?.image || cover(featured(site)[0]),
    exists,
    privateRoute,
    p,
    svc,
  }
}
export const safeJson = (x: unknown) =>
  JSON.stringify(x).replaceAll('<', '\\u003c').replaceAll('>', '\\u003e').replaceAll('&', '\\u0026')
