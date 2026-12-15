import { useEffect } from 'react'
import Lenis from 'lenis'
import 'lenis/dist/lenis.css'

const DESKTOP = '(min-width: 768px)'
const REDUCED_MOTION = '(prefers-reduced-motion: reduce)'
const FINE_POINTER = '(hover: hover) and (pointer: fine)'

// The stack (desktop): the intro, then the cards. Whatever is in front sits
// low and large; everything behind it is smaller and higher, receding straight
// up into the distance. Scrolling down pushes the front one back and brings the
// next up from the foot of the screen, one at a time, so each one travels the
// same straight path up the middle, from the bottom of the screen to the top.
const STEP = 0.8 // of the screen height: how far to scroll to bring the next one forward
const FRONT = 0.45 // of the screen height: where the front card's picture starts (the intro centres)
const SHRINK = 0.64 // each card back is this much smaller...
const RISE = 0.5 // ...and the first one back sits this much of the front card's height higher,
const RISE_EASE = 0.72 // each further rise this much shorter than the last
const VISIBLE = 3 // cards deeper than this have faded into the distance
const DROP = 0.32 // of the screen height: how much further down a card starts its way in
const ARRIVE = 0.5 // a card on its way in fades in over this much of the way
const LOOK = { x: 56, y: 26 } // px: how far the far cards shift against the cursor
const LOOK_EASE = 0.35 // s

// Where the page was scrolled to, so coming back from a detail page lands you
// on the same card instead of at the top.
let savedScroll = 0

// Work to do every frame just after the page has scrolled for that frame (the
// WebGL cards, useGlCards). One loop runs both, in that order, so what's drawn
// always matches where the cards are.
const frameHooks = new Set<(now: number) => void>()
export function onFrame(fn: (now: number) => void) {
  frameHooks.add(fn)
  return () => void frameHooks.delete(fn)
}

// Fired on window whenever the card under the cursor changes, with its id (or
// null). The stack moves under a cursor that may not be moving, and the browser
// only works out what's hovered when the pointer moves, so the page takes its
// hover from this (HomePage), while scrolling as much as at rest.
export const HOVER_EVENT = 'portfolio:hover'

// Scrolls card `index` to the front of the stack. False when there is no
// stack (phones) or it's already in front, so the click can open it instead.
let forward: ((index: number) => boolean) | null = null
export function bringForward(index: number) {
  return forward?.(index) ?? false
}

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v))
const easeOut = (t: number) => 1 - (1 - t) ** 3

/**
 * The home page is one pinned screen: the intro in front, and as you scroll
 * down it recedes and the cards arrive in front of it one after another, each
 * pushing the last further back, until the last card is in front. On desktop
 * wheel and trackpad input is eased (Lenis); below 768px the intro and cards
 * simply list down the page and the browser scrolls on its own.
 */
export function useSmoothScroll() {
  useEffect(() => {
    const root = document.documentElement
    root.classList.add('is-home')
    const desktop = window.matchMedia(DESKTOP)
    const reduced = window.matchMedia(REDUCED_MOTION)
    const fine = window.matchMedia(FINE_POINTER)
    let lenis: Lenis | null = null

    // The pinned stack: the section is as tall as it takes to bring every card
    // forward, and scrolling through it moves the stack. The intro is the first
    // in it, then the cards, nearest last.
    const section = document.querySelector<HTMLElement>('.cards')
    const list = section?.querySelector<HTMLElement>('.projects')
    const intro = section?.querySelector<HTMLElement>('.intro') ?? null
    const cards = list ? [...list.querySelectorAll<HTMLElement>('.project')] : []
    const media = cards.map((c) => c.querySelector<HTMLElement>('.media')!)
    const items = intro ? [intro, ...cards] : cards
    const first = intro ? 1 : 0 // the first card's place in the stack
    const last = items.length - 1
    let stacked = false
    let sectionTop = 0
    let step = 1
    let heads: number[] = [] // above each one's anchor (the cards' titles, over their pictures), px
    let frontH = 0 // the pictures' height, unscaled
    let introTop = 0 // where the intro starts when it's in front: centred
    let written: string[] = [] // each one's last transform, to skip unchanged writes
    let dirty = true

    // the cursor, for looking around the stack (-1..1 from the middle), eased
    const look = { x: 0, y: 0, tx: 0, ty: 0 }
    const pointer = { x: 0, y: 0, inside: false } // where it is, in px
    let hovered: string | null = null // the card last found under it
    let hoverDirty = false // look again this frame
    const onPointer = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return
      pointer.x = e.clientX
      pointer.y = e.clientY
      pointer.inside = true
      hoverDirty = true
      look.tx = (e.clientX / window.innerWidth) * 2 - 1
      look.ty = (e.clientY / window.innerHeight) * 2 - 1
    }
    const onLeave = () => {
      pointer.inside = false
      hovered = null // the card's own pointerleave lets go of it
      look.tx = 0
      look.ty = 0
    }

    const progress = () => clamp((window.scrollY - sectionTop) / step, 0, last)

    const layout = () => {
      if (!stacked) return
      const p = progress()
      const vh = window.innerHeight
      const front = vh * FRONT
      // the rise from one to the next, kept short enough that the third back
      // still starts on screen
      const rise = Math.min(frontH * RISE, (front - vh * 0.06) / (1 + RISE_EASE))
      items.forEach((el, j) => {
        // 0 in front, 1 the next one back (already passed); below 0 it's still
        // on its way, coming toward the front from nearer you
        const d = p - j
        const s = SHRINK ** d
        // The path, straight up the middle: rising and shrinking step by step
        // as it goes back; on the way in, coming up from below the screen.
        const top =
          (el === intro ? introTop : front) -
          (rise * (1 - RISE_EASE ** d)) / (1 - RISE_EASE) +
          (d < 0 ? DROP * vh * d * d : 0)
        const away = 1 - s // the further back, the more it shifts as you look around
        const x = -look.x * LOOK.x * away
        const y = top - heads[j] * s - look.y * LOOK.y * away
        const transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) scale(${s.toFixed(4)})`
        if (transform === written[j]) return
        written[j] = transform
        const fade = d < 0 ? clamp((1 + d) / ARRIVE) : clamp((VISIBLE - d) / 0.8)
        el.style.transform = transform
        el.style.setProperty('--fade', fade.toFixed(3))
        if (el === intro) return
        // only the front card's title shows (and any card's, hovered)
        el.style.setProperty('--title', clamp(1 - Math.abs(d) * 1.8).toFixed(3))
        // parallax: the picture slides against its card as the card moves back
        el.style.setProperty('--par', clamp(d, -1.2, 1.2).toFixed(4))
        // still on its way in from in front of you, a card is out of focus
        el.style.setProperty('--defocus', d < 0 ? (-d * 24).toFixed(2) : '0')
        el.toggleAttribute('data-gone', fade < 0.04)
        el.toggleAttribute('data-front', Math.abs(d) < 0.5)
      })
      hoverDirty = true
    }

    // Which card is under the cursor now that the stack (or the cursor) has
    // moved; tell the page when that changes.
    const syncHover = () => {
      if (!stacked || !pointer.inside) return
      const link = document.elementFromPoint(pointer.x, pointer.y)?.closest('.project-link')
      const id = link?.closest<HTMLElement>('.project')?.dataset.id ?? null
      if (id === hovered) return
      hovered = id
      window.dispatchEvent(new CustomEvent(HOVER_EVENT, { detail: id }))
    }

    let settle: number | undefined
    // Once the scrolling stops between two cards, ease on to the nearer one,
    // so the stack always comes to rest with a card in front. True if it did.
    const snap = () => {
      if (!lenis || !stacked || reduced.matches) return false
      const raw = (window.scrollY - sectionTop) / step
      if (raw <= 0 || raw >= last) return false
      const to = Math.round(raw)
      if (Math.abs(raw - to) * step < 2) return false
      lenis.scrollTo(sectionTop + to * step, { duration: 0.7, easing: easeOut })
      return true
    }
    const place = () => {
      // still for a moment: settle onto a card
      window.clearTimeout(settle)
      settle = window.setTimeout(snap, 150)
      dirty = false
      layout()
    }

    const measure = () => {
      if (!section || !list) return
      stacked = desktop.matches && cards.length > 0
      step = Math.round(window.innerHeight * STEP)
      section.style.setProperty('--scroll-len', `${stacked ? step * last : 0}px`)
      sectionTop = section.getBoundingClientRect().top + window.scrollY
      heads = items.map((el) => (el === intro ? 0 : el.querySelector<HTMLElement>('.media')!.offsetTop))
      frontH = media[0]?.offsetHeight ?? 0
      introTop = intro ? (window.innerHeight - intro.offsetHeight) / 2 : 0
      written = []
      items.forEach((el, j) => {
        if (stacked) {
          if (el !== intro) el.style.zIndex = String(j) // nearer (later) cards on top
          return
        }
        el.style.removeProperty('transform')
        el.style.removeProperty('z-index')
        for (const v of ['--fade', '--title', '--par', '--defocus']) el.style.removeProperty(v)
        el.removeAttribute('data-gone')
        el.removeAttribute('data-front')
      })
      lenis?.resize()
      layout()
    }

    forward = (index) => {
      const j = index + first
      if (!stacked || Math.abs(j - progress()) < 0.5) return false
      const to = sectionTop + j * step
      if (lenis) lenis.scrollTo(to, { duration: 1, easing: easeOut, immediate: reduced.matches })
      else window.scrollTo({ top: to, behavior: reduced.matches ? 'auto' : 'smooth' })
      return true
    }

    const start = () => {
      lenis?.destroy()
      lenis = desktop.matches ? new Lenis({ lerp: reduced.matches ? 1 : 0.1 }) : null
      // moved in step with Lenis, in the same frame it scrolls
      lenis?.on('scroll', place)
      measure()
    }

    // Re-measure whenever the page changes size (web fonts swapping in,
    // images, the window).
    const track = document.querySelector('.track')
    const sizeObserver = new ResizeObserver(measure)
    if (track) sizeObserver.observe(track, { box: 'border-box' })
    document.fonts?.ready.then(measure)
    window.addEventListener('load', measure)
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', place, { passive: true }) // keys, scrollbar, no Lenis
    window.addEventListener('pointermove', onPointer, { passive: true })
    root.addEventListener('pointerleave', onLeave)
    window.addEventListener('blur', onLeave)

    start()
    let prev = 0
    let raf = requestAnimationFrame(function frame(now) {
      lenis?.raf(now)
      // ease the look toward the cursor, laying the stack out again while it moves
      const dt = prev ? Math.min(0.05, (now - prev) / 1000) : 0
      prev = now
      const lookAround = fine.matches && !reduced.matches
      const tx = lookAround ? look.tx : 0
      const ty = lookAround ? look.ty : 0
      if (Math.abs(tx - look.x) + Math.abs(ty - look.y) > 0.0005) {
        const k = 1 - Math.exp(-dt / LOOK_EASE)
        look.x += (tx - look.x) * k
        look.y += (ty - look.y) * k
        dirty = true
      }
      if (dirty) {
        dirty = false
        layout()
      }
      if (hoverDirty) {
        hoverDirty = false
        syncHover()
      }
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
      forward = null
      window.removeEventListener('hashchange', remember)
      window.removeEventListener('portfolio:leave', remember)
      root.classList.remove('is-home')
      desktop.removeEventListener('change', start)
      reduced.removeEventListener('change', start)
      window.removeEventListener('load', measure)
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', place)
      window.removeEventListener('pointermove', onPointer)
      root.removeEventListener('pointerleave', onLeave)
      window.removeEventListener('blur', onLeave)
      sizeObserver.disconnect()
      cancelAnimationFrame(raf)
      window.clearTimeout(settle)
      lenis?.destroy()
    }
  }, [])
}
