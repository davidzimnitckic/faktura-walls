import { useEffect, useRef } from 'react'
import PhotoSwipe from 'photoswipe'
import 'photoswipe/style.css'
import './viewer.css'
import type { Photo } from './types'

type Props = { images: Photo[]; start: number; close: () => void }
export default function Viewer(props: Props) {
  // Keep the open sequence stable while its parent renders.
  const snapshot = useRef(props)
  useEffect(() => {
    const { images, start, close } = snapshot.current
    const viewer = new PhotoSwipe({
      dataSource: images.map(({ url, thumb, width, height, alt }) => ({
        src: url,
        msrc: thumb,
        width,
        height,
        alt,
      })),
      index: start,
      mainClass: 'faktura-viewer',
      bgOpacity: 1,
      showHideAnimationType: 'fade',
      showAnimationDuration: 0,
      hideAnimationDuration: 180,
      wheelToZoom: true,
      secondaryZoomLevel: (level) => level.fit * 2.35,
      maxZoomLevel: (level) => Math.max(2, level.fit * 5),
      paddingFn: ({ x, y }) => ({
        top: y < 460 ? 12 : 58,
        bottom: y < 460 ? 14 : 72,
        left: x > 850 ? 72 : 0,
        right: x > 850 ? 72 : 0,
      }),
      closeTitle: 'Закрыть',
      zoomTitle: 'Изменить масштаб',
      arrowPrevTitle: 'Предыдущая фотография',
      arrowNextTitle: 'Следующая фотография',
      errorMsg: 'Не удалось загрузить фото',
    })
    viewer.on('uiRegister', () =>
      viewer.ui?.registerElement({
        name: 'caption',
        appendTo: 'root',
        order: 9,
        onInit(el) {
          el.setAttribute('aria-live', 'polite')
          const update = () => {
            const p = images[viewer.currIndex]
            el.textContent = p.caption || p.alt
          }
          viewer.on('change', update)
          update()
        },
      }),
    )
    viewer.on('destroy', close)
    viewer.init()
    viewer.element?.setAttribute('aria-label', 'Просмотр фотографий')
    viewer.element?.setAttribute('aria-modal', 'true')
    return () => {
      viewer.off('destroy', close)
      viewer.destroy()
    }
  }, [])
  return null
}
