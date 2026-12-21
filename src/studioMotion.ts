import { useEffect } from 'react'

const desktopMotion =
  '(min-width: 951px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)'

// Leave server-rendered content visible. Animate each element just once when it enters the viewport.
export function observeEntrances(scope: Element, selector: string) {
  if (!('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const observer = new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue
        observer.unobserve(target)
        if (!target.matches(':focus-within')) target.classList.add('in-view')
      }
    },
    { rootMargin: '0px 0px 12px' },
  )
  scope.querySelectorAll(selector).forEach((node) => {
    if (node.getBoundingClientRect().top >= innerHeight) observer.observe(node)
  })
  return () => observer.disconnect()
}

function magneticButtons(scope: HTMLElement) {
  const controller = new AbortController()
  const { signal } = controller
  let active: HTMLElement | null = null
  function reset() {
    active?.style.removeProperty('translate')
    active = null
  }
  scope.addEventListener(
    'pointermove',
    (event) => {
      const button =
        event.pointerType === 'mouse' && event.target instanceof Element
          ? event.target.closest<HTMLElement>(
              '.solid:enabled, a.solid, .discuss, .explore, .arrows .round, .foot .round',
            )
          : null
      if (active !== button) reset()
      if (!button) return
      active = button
      const box = button.getBoundingClientRect()
      const x = ((event.clientX - box.left) / box.width - 0.5) * 11
      const y = ((event.clientY - box.top) / box.height - 0.5) * 7
      button.style.translate = x + 'px ' + y + 'px'
    },
    { signal },
  )
  scope.addEventListener('pointerleave', reset, { signal })
  scope.addEventListener('focusin', reset, { signal })
  window.addEventListener('scroll', reset, { signal, passive: true })
  window.addEventListener('blur', reset, { signal })
  return () => {
    controller.abort()
    reset()
  }
}

export function useStudioMotion(path: string) {
  useEffect(() => {
    const scope = document.querySelector<HTMLElement>('.studio')!
    const stopEntrances = observeEntrances(
      scope,
      [
        '.section-top',
        '.service',
        '.service-print',
        '.service-notes',
        '.studio-portrait',
        '.about-head > div:last-child',
        '.process li',
        '.foldout li',
        '.steps h2',
        '.contacts > div:first-child',
        '.review-grid blockquote',
        '.detail figure + figure',
        '.service-copy',
        '.review-write h2',
        '.next-work',
      ].join(','),
    )
    if (!window.matchMedia) return stopEntrances

    const desktop = matchMedia(desktopMotion)
    let stop: (() => void) | undefined
    function sync() {
      stop?.()
      if (!desktop.matches) return
      const unbindButtons = magneticButtons(scope)
      let active = true
      let destroy: (() => void) | undefined
      void import('lenis')
        .then(({ default: Lenis }) => {
          if (!active) return
          const scroll = new Lenis({
            autoRaf: true,
            lerp: 0.15,
            anchors: true,
            stopInertiaOnNavigate: true,
            prevent: (el) => el.matches('textarea, select, [data-lenis-prevent]'),
          })
          const pause = () => {
            if (document.body.querySelector('.pswp')) scroll.stop()
            else scroll.start()
          }
          const dialogs = new MutationObserver(pause)
          dialogs.observe(document.body, { childList: true })
          pause()
          destroy = () => {
            dialogs.disconnect()
            scroll.destroy()
          }
        })
        .catch(() => {
          /* Keep native scrolling if the optional chunk is unavailable. */
        })
      stop = () => {
        active = false
        unbindButtons()
        destroy?.()
      }
    }
    sync()
    desktop.addEventListener('change', sync)
    return () => {
      desktop.removeEventListener('change', sync)
      stop?.()
      stopEntrances?.()
    }
  }, [path])
}
