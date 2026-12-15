import { useEffect, type RefObject } from 'react'
import { isLite } from '../lib/device'
import { onFrame } from './useSmoothScroll'

const CLASS = 'gl-cards' // styles.css hides the CSS cards' pictures while this is on

/**
 * On desktop, draws the cards' pictures with WebGL (lib/glCards.ts) on a
 * canvas in `host`, in place of the CSS version. three.js loads only here,
 * after the page is up; until it's ready, or if WebGL isn't available, the CSS
 * cards show. Phones and touch tablets keep the CSS cards.
 *
 * Every run gets a canvas of its own: a WebGL context is tied to its canvas,
 * and one run tearing its context down must never take a later run's with it
 * (React runs effects twice in development).
 */
export function useGlCards(host: RefObject<HTMLElement | null>, list: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const box = host.current
    const row = list.current
    if (!box || !row || isLite() || !window.matchMedia('(min-width: 768px)').matches) return

    const canvas = document.createElement('canvas')
    box.append(canvas)
    let cancelled = false
    let stop: (() => void) | undefined
    let dispose: (() => void) | undefined
    import('../lib/glCards')
      .then(({ createGlCards }) => createGlCards(canvas, row))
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
      canvas.remove()
    }
  }, [host, list])
}
