// Register before pagereveal, which can run before React hydrates the incoming document.
;(() => {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const isProject = (path) => /^\/portfolio\/[^/]+$/.test(path)

  function share(transition, other, leaving) {
    if (!transition || !other || reduced.matches) return
    const here = location.pathname
    const there = new URL(other).pathname
    if (isProject(here) === isProject(there)) return
    const listing = isProject(here) ? there : here
    if (listing !== '/' && listing !== '/portfolio' && !listing.startsWith('/services/')) return

    // A featured project can also appear further down the page. Only use the visible source.
    const selector = isProject(here)
      ? '.detail figure:first-child .photo-open'
      : '.work-image a[href="' +
        CSS.escape(there) +
        '"], .hero-art:has(a[href="' +
        CSS.escape(there) +
        '"]) .hero-img'
    let image,
      area = 0
    for (const el of document.querySelectorAll(selector)) {
      const box = el.getBoundingClientRect()
      const visible = box.width * (Math.min(innerHeight, box.bottom) - Math.max(0, box.top))
      if (visible > area) {
        image = el
        area = visible
      }
    }
    if (!image) return
    image.style.viewTransitionName = 'surface'
    const clear = () => image.style.removeProperty('view-transition-name')
    const done = leaving ? transition.finished : transition.ready
    done.then(clear, clear)
  }

  window.addEventListener('pageswap', (e) => share(e.viewTransition, e.activation?.entry?.url, true))
  window.addEventListener('pagereveal', (e) => {
    const activation = window.navigation?.activation
    if (activation?.navigationType === 'traverse') document.documentElement.dataset.returning = ''
    share(e.viewTransition, activation?.from?.url, false)
  })
})()
