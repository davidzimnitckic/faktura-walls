// Runs in the public document head before the first paint, independent of React hydration.
;(() => {
  const root = document.documentElement
  const key = 'faktura:theme'
  const color = document.querySelector('meta[name="theme-color"]')

  function apply(theme) {
    root.dataset.theme = theme
    if (color) color.content = theme === 'evening' ? '#20221d' : '#f6f4ee'
  }

  function restore() {
    try {
      apply(localStorage.getItem(key) === 'evening' ? 'evening' : 'day')
    } catch {
      apply(root.dataset.theme || 'day')
    }
  }

  restore()
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) restore()
  })
  window.addEventListener('storage', (event) => {
    if (event.key === key || event.key === null) restore()
  })

  document.addEventListener('click', (event) => {
    if (!(event.target instanceof Element)) return
    const button = event.target.closest('.studio-header .appearance-switch')
    if (!button || root.hasAttribute('data-switching-theme')) return

    const theme = root.dataset.theme === 'evening' ? 'day' : 'evening'
    const change = () => {
      apply(theme)
      try {
        localStorage.setItem(key, theme)
      } catch {
        // Storage can be disabled. Switching still works for the open page.
      }
    }
    if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      change()
      return
    }

    const { left, top, width, height } = button.getBoundingClientRect()
    const x = left + width / 2
    const y = top + height / 2
    const radius = Math.ceil(Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)))
    root.style.setProperty('--theme-center', x + 'px ' + y + 'px')
    root.style.setProperty('--theme-radius', radius + 'px')
    root.setAttribute('data-switching-theme', '')
    const finish = () => {
      root.removeAttribute('data-switching-theme')
      root.style.removeProperty('--theme-center')
      root.style.removeProperty('--theme-radius')
    }
    const transition = document.startViewTransition(change)
    transition.finished.then(finish, finish)
  })
})()
