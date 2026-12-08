import { useEffect, type RefObject } from 'react'
import { isLite } from '../lib/device'
import { onFrame } from './useSmoothScroll'

const CLASS = 'gl-cards' // styles.css hides the CSS cards' pictures while this is on

/**
 * On desktop, draws the cards' pictures with WebGL (lib/glCards.ts) on
 * `canvas`, in place of the CSS version. three.js loads only here, after the
 * page is up; until it's ready, or if WebGL isn't available, the CSS cards
 * show. Phones and touch tablets keep the CSS cards.
 */
export function useGlCards(canvas: RefObject<HTMLCanvasElement | null>, list: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = canvas.current
    const row = list.current
    if (!el || !row || isLite() || !window.matchMedia('(min-width: 768px)').matches) return

    let cancelled = false
    let stop: (() => void) | undefined
    let dispose: (() => void) | undefined
    import('../lib/glCards')
      .then(({ createGlCards }) => createGlCards(el, row))
      .then((gl) => {
        if (cancelled) return gl.dispose()
        dispose = gl.dispose
        stop = onFrame(gl.render)
        document.documentElement.classList.add(CLASS)
      })
      .catch(() => {}) // no WebGL, or a picture didn't load: the CSS cards stay

    return () => {
      cancelled = true
      stop?.()
      document.documentElement.classList.remove(CLASS)
      dispose?.()
    }
  }, [canvas, list])
}
