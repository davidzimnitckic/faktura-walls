import { lazy, Suspense } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Site } from './types'
import '@fontsource-variable/manrope/wght.css'
import '@fontsource-variable/cormorant-garamond/wght.css'
import '@fontsource-variable/cormorant-garamond/wght-italic.css'
import './styles.css'
import { PublicSite } from './PublicSite'
import './motion.css'
import './atelier.css'

const container = document.getElementById('root')!
const site: Site | null = JSON.parse(document.getElementById('catalog')!.textContent!)
if (site) {
  hydrateRoot(
    container,
    <BrowserRouter>
      <PublicSite site={site} />
    </BrowserRouter>,
  )
} else {
  const Cabinet = lazy(() => import('./cabinet'))
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 10000 } } })
  createRoot(container).render(
    <BrowserRouter>
      <QueryClientProvider client={client}>
        <Suspense
          fallback={
            <div role="status" className="p-8">
              Открываем кабинет…
            </div>
          }
        >
          <Cabinet />
        </Suspense>
      </QueryClientProvider>
    </BrowserRouter>,
  )
}
