import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router-dom'
import { PublicSite } from './PublicSite'
import { pageInfo, safeJson, titles } from './catalog'
import type { Site } from './types'
import bodyFont from '@fontsource-variable/manrope/files/manrope-cyrillic-wght-normal.woff2?url'
import headingFont from '@fontsource-variable/cormorant-garamond/files/cormorant-garamond-cyrillic-wght-normal.woff2?url'
import italicFont from '@fontsource-variable/cormorant-garamond/files/cormorant-garamond-cyrillic-wght-italic.woff2?url'

const esc = (s: string) =>
  s.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
export function render(path: string, site: Site, base: string, indexable: boolean, category = '') {
  const { title, description, photo, exists, privateRoute, p, svc } = pageInfo(site, path)
  const url = base + path
  const s = site.settings
  const business = {
    '@type': 'ProfessionalService',
    '@id': base + '/#studio',
    name: s.brand,
    url: base + '/',
    telephone: s.phone || undefined,
    email: s.email || undefined,
    areaServed: s.city || undefined,
  }
  const schema: unknown[] = [business]
  if (path !== '/' && !privateRoute && exists) {
    const parent = p ? '/portfolio' : svc ? '/services' : ''
    const crumbs = [
      ['Главная', '/'],
      ...(parent ? [[titles[parent], parent]] : []),
      [p?.title || svc?.title || titles[path], path],
    ]
    schema.push({
      '@type': 'BreadcrumbList',
      itemListElement: crumbs.map(([name, href], i) => ({
        '@type': 'ListItem',
        position: i + 1,
        name,
        item: base + href,
      })),
    })
  }
  if (svc)
    schema.push({
      '@type': 'Service',
      name: svc.title,
      description: svc.short_description,
      provider: { '@id': base + '/#studio' },
      url,
    })
  const head = [
    '<title>' + esc(title) + '</title>',
    ...[bodyFont, ...(!privateRoute ? [headingFont] : []), ...(path === '/' ? [italicFont] : [])].map(
      (src) => '<link rel="preload" href="' + esc(src) + '" as="font" type="font/woff2" crossorigin />',
    ),
    !privateRoute
      ? '<style>@media (prefers-reduced-motion: no-preference) { @view-transition { navigation: auto; } }</style>' +
        '<script src="/appearance.js"></script><script async blocking="render" src="/project-transition.js"></script>'
      : '',
    '<meta name="description" content="' + esc(description) + '">',
    !exists || privateRoute || !indexable ? '<meta name="robots" content="noindex,nofollow">' : '',
    !exists || privateRoute ? '' : '<link rel="canonical" href="' + esc(url) + '">',
    ...Object.entries({
      title,
      description,
      type: 'website',
      url,
      locale: 'ru_RU',
      ...(photo ? { image: new URL(photo.url, base).href } : {}),
    }).map(([k, v]) => '<meta property="og:' + k + '" content="' + esc(v) + '">'),
    !exists || privateRoute
      ? ''
      : '<script type="application/ld+json">' +
        safeJson({ '@context': 'https://schema.org', '@graph': schema }) +
        '</script>',
  ].join('\n')
  const html = privateRoute
    ? ''
    : renderToString(
        <StaticRouter location={category ? path + '?category=' + encodeURIComponent(category) : path}>
          <PublicSite site={site} />
        </StaticRouter>,
      )
  return { html, head, data: safeJson(privateRoute ? null : site), status: exists ? 200 : 404 }
}
