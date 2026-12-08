import { useEffect } from 'react'
import Lenis from 'lenis'
import 'lenis/dist/lenis.css'

const DESKTOP = '(min-width: 768px)'
const REDUCED_MOTION = '(prefers-reduced-motion: reduce)'

// Where the page was scrolled to, so coming back from a detail page lands you
// on the same card instead of at the top.
let savedScroll = 0

// Work to do every frame just after the page has scrolled for that frame (the
// WebGL cards, useGlCards). One loop runs both, in that order, so what's drawn
// always matches where the row is.
const frameHooks = new Set<(now: number) => void>()
export function onFrame(fn: (now: number) => void) {
  frameHooks.add(fn)
  return () => void frameHooks.delete(fn)
}

/**
 * The home page scrolls down: the intro fills the first screen, then the cards'
 * screen pins in place and, as you keep scrolling down, the row of cards moves
 * sideways until the last card sits in the middle. On desktop wheel and
 * trackpad input is eased (Lenis); below 768px the cards simply stack and the
 * browser scrolls on its own.
 */
export function useSmoothScroll() {
  useEffect(() => {
    document.documentElement.classList.add('is-home')
    const desktop = window.matchMedia(DESKTOP)
    const reduced = window.matchMedia(REDUCED_MOTION)
    let lenis: Lenis | null = null

    // The pinned cards: the section is as tall as the row is too wide, and
    // scrolling through it slides the row left by the same amount.
    const section = document.querySelector<HTMLElement>('.cards')
    const row = section?.querySelector<HTMLElement>('.projects')
    const cards = row ? [...row.querySelectorAll<HTMLElement>('.project')] : []
    let centres: number[] = [] // each card's middle, along the unmoved row
    let sectionTop = 0
    let len = 0
    let settle: number | undefined
    const root = document.documentElement
    const place = () => {
      // marks the page as scrolling until it has been still a moment (styles.css)
      root.classList.add('is-scrolling')
      window.clearTimeout(settle)
      settle = window.setTimeout(() => root.classList.remove('is-scrolling'), 120)
      if (!row) return
      const x = Math.min(len, Math.max(0, window.scrollY - sectionTop))
      row.style.transform = len ? `translate3d(${-x}px, 0, 0)` : ''
      // Parallax: each picture lags behind its card as the row moves, by how
      // far the card is from the middle of the screen (--par, -1 at the left
      // edge to 1 at the right; styles.css turns it into the shift).
      if (!len) return
      const vw = window.innerWidth
      cards.forEach((card, i) => {
        const par = Math.max(-1.2, Math.min(1.2, (centres[i] - x - vw / 2) / vw))
        card.style.setProperty('--par', par.toFixed(4))
      })
    }
    const measure = () => {
      if (!section || !row) return
      len = desktop.matches ? Math.max(0, Math.round(row.offsetWidth - window.innerWidth)) : 0
      section.style.setProperty('--scroll-len', `${len}px`)
      sectionTop = section.getBoundingClientRect().top + window.scrollY
      centres = cards.map((c) => c.offsetLeft + c.offsetWidth / 2)
      if (!len) cards.forEach((c) => c.style.removeProperty('--par'))
      lenis?.resize()
      place()
    }

    const start = () => {
      lenis?.destroy()
      lenis = desktop.matches ? new Lenis({ lerp: reduced.matches ? 1 : 0.1 }) : null
      // moved in step with Lenis, in the same frame it scrolls
      lenis?.on('scroll', place)
      measure()
    }

    // Re-measure whenever the row or page changes size (web fonts swapping in,
    // images, the window), so the row always ends with the last card centred.
    const track = document.querySelector('.track')
    const sizeObserver = new ResizeObserver(measure)
    if (track) sizeObserver.observe(track, { box: 'border-box' })
    if (row) sizeObserver.observe(row, { box: 'border-box' })
    document.fonts?.ready.then(measure)
    window.addEventListener('load', measure)
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', place, { passive: true }) // keys, scrollbar, no Lenis

    start()
    let raf = requestAnimationFrame(function frame(now) {
      lenis?.raf(now)
      frameHooks.forEach((fn) => fn(now))
      raf = requestAnimationFrame(frame)
    })
    // Remember the position the moment a link leaves the page. By the time this
    // effect cleans up, the cards are already gone and the position reads 0.
    const remember = () => {
      savedScroll = window.scrollY
    }
    window.addEventListener('hashchange', remember)
    window.addEventListener('portfolio:leave', remember)

    if (savedScroll) {
      window.scrollTo(0, savedScroll)
      place()
      ;(lenis as Lenis | null)?.scrollTo(savedScroll, { immediate: true }) // set inside start()
    }
    desktop.addEventListener('change', start)
    reduced.addEventListener('change', start)

    return () => {
      window.removeEventListener('hashchange', remember)
      window.removeEventListener('portfolio:leave', remember)
      document.documentElement.classList.remove('is-home')
      desktop.removeEventListener('change', start)
      reduced.removeEventListener('change', start)
      window.removeEventListener('load', measure)
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', place)
      sizeObserver.disconnect()
      cancelAnimationFrame(raf)
      window.clearTimeout(settle)
      root.classList.remove('is-scrolling')
      lenis?.destroy()
    }
  }, [])
}
