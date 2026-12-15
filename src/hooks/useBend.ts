import { useEffect, type RefObject } from 'react'

const DESKTOP = '(min-width: 768px)'
const REDUCED_MOTION = '(prefers-reduced-motion: reduce)'

// The article bends back as it rises. Above a line a little over halfway up
// the screen it curves away from you, as if the page were rolling over the top
// of a drum on its way out (into the fade under the title).
const FROM = 0.6 // of the screen height, from the top: where the bend begins
const RADIUS = 0.6 // of the screen height: the drum's; the smaller, the sharper the bend
const DEPTH = 1.4 // of the screen height: how far away you're looking from
const EASE_IN = 0.25 // of the screen height: the bend grows in over this much scrolling from the top
// A screenshot is far taller than a few lines of text: tilted in one piece it
// would read as a flat card leaning back, not as part of the curve. In the
// bend it's drawn instead as strips this tall, each tilted to its own place on
// the drum, so it curves as smoothly as the text does.
const STRIP = 40 // px

type Box = { top: number; left: number; w: number; h: number }
type Strips = { group: HTMLElement; strips: HTMLElement[]; boxes: Box[] }
type Prop = 'transform' | 'opacity' | 'visibility'

/**
 * Bends the detail page's article (the blocks of .cs-body inside `scroller`)
 * back as it scrolls up (desktop). Each block is tilted and pushed back as if
 * it lay on the drum, all seen from one point in the middle of the screen, so
 * together they make one curve. At the very top of the page nothing is bent;
 * the bend comes in as you start scrolling.
 */
export function useBend(scroller: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = scroller.current
    const body = el?.querySelector<HTMLElement>('.cs-body')
    if (!el || !body) return
    const desktop = window.matchMedia(DESKTOP)
    const reduced = window.matchMedia(REDUCED_MOTION)

    // Where the strips are drawn: copies of the screenshots' blocks, cut into
    // strips, in the same place in the article. Only looked at, never used:
    // the real block stays where it is, see-through, and takes the clicks.
    const layer = document.createElement('div')
    layer.className = 'cs-bend'
    layer.setAttribute('aria-hidden', 'true')
    layer.inert = true
    layer.style.cssText = 'position:absolute;top:0;left:0;width:0;height:0;pointer-events:none'

    let blocks: HTMLElement[] = []
    let boxes: Box[] = [] // each block's place in the article, unbent (offsets ignore transforms)
    let cut: (Strips | null)[] = [] // its strips, once it has needed them
    let written = new WeakMap<HTMLElement, Partial<Record<Prop, string>>>() // skip unchanged writes
    let on = false
    let raf = 0

    const write = (node: HTMLElement, prop: Prop, value: string) => {
      const last = written.get(node) ?? {}
      if (last[prop] === value) return
      last[prop] = value
      written.set(node, last)
      node.style[prop] = value
    }

    // The tilt and place on the drum for a box `top` px from the top of the
    // screen (unbent), or '' below the bend
    const curve = (top: number, { left, w, h }: Box, k: number, vw: number, vh: number) => {
      const from = vh * FROM
      const mid = top + h / 2
      const s = from - mid // how far past the start of the bend, along the page
      if (k <= 0 || s <= 0) return ''
      const r = (vh * RADIUS) / k // the drum, flat at the very top of the page
      const a = s / r // its tilt
      const dy = from - r * Math.sin(a) - mid // the drum shortens the way up...
      const z = -r * (1 - Math.cos(a)) // ...and takes it away from you
      // seen from the middle of the screen: the vanishing point in the box's own terms
      const ox = vw / 2 - left
      const oy = vh / 2 - top
      return (
        `translate(${ox.toFixed(1)}px, ${oy.toFixed(1)}px) perspective(${(vh * DEPTH).toFixed(0)}px) ` +
        `translate3d(${(w / 2 - ox).toFixed(1)}px, ${(h / 2 - oy + dy).toFixed(2)}px, ${z.toFixed(2)}px) ` +
        `rotateX(${a.toFixed(4)}rad) translate(${(-w / 2).toFixed(1)}px, ${(-h / 2).toFixed(1)}px)`
      )
    }

    const stripsFor = (i: number) => {
      if (cut[i]) return cut[i]!
      const block = blocks[i]
      const box = boxes[i]
      const group = document.createElement('div')
      group.style.visibility = 'hidden'
      const strips: HTMLElement[] = []
      const parts: Box[] = []
      for (let top = 0; top < box.h; top += STRIP) {
        const h = Math.min(STRIP, box.h - top)
        const strip = document.createElement('div')
        // a pixel taller than its share, under the next strip, so no hairline shows between them
        strip.style.cssText =
          `position:absolute;left:${box.left}px;top:${box.top + top}px;width:${box.w}px;` +
          `height:${h + (top + h < box.h ? 1 : 0)}px;overflow:hidden;transform-origin:0 0`
        const copy = block.cloneNode(true) as HTMLElement
        Object.assign(copy.style, {
          position: 'absolute',
          top: `${-top}px`,
          left: '0',
          width: `${box.w}px`,
          margin: '0',
          transform: 'none',
          translate: 'none',
          opacity: '1',
          animation: 'none',
        })
        // the picture is already decoded for the real block: draw it straight away
        for (const img of copy.querySelectorAll('img')) {
          img.loading = 'eager'
          img.decoding = 'sync'
          if (!img.hasAttribute('data-ready')) img.addEventListener('load', () => img.setAttribute('data-ready', ''), { once: true })
        }
        strip.append(copy)
        group.append(strip)
        strips.push(strip)
        parts.push({ top, left: box.left, w: box.w, h })
      }
      layer.append(group)
      return (cut[i] = { group, strips, boxes: parts })
    }

    const bend = () => {
      raf = 0
      if (!on) return
      const vh = el.clientHeight
      const vw = el.clientWidth
      const from = vh * FROM
      const scroll = el.scrollTop
      const k = Math.min(1, scroll / (vh * EASE_IN))
      blocks.forEach((block, i) => {
        const box = boxes[i]
        const top = box.top - scroll // on screen, unbent
        const shown = top + box.h > 0 && top < vh
        // in one piece (it also keeps the real block, see-through, roughly
        // where it's drawn, for the clicks)
        write(block, 'transform', shown ? curve(top, box, k, vw, vh) : '')
        const inStrips = shown && k > 0 && top < from && block.querySelector('img') !== null
        if (!inStrips) {
          if (cut[i]) write(cut[i]!.group, 'visibility', 'hidden')
          write(block, 'opacity', '')
          // coming up to the bend: cut it into strips ahead of time
          if (!cut[i] && block.querySelector('img') && top < from + vh && top + box.h > 0) later(i)
          return
        }
        const { group, strips, boxes: parts } = stripsFor(i)
        write(group, 'visibility', '')
        write(block, 'opacity', '0')
        strips.forEach((strip, j) => {
          const part = parts[j]
          const at = top + part.top
          const seen = at + part.h > 0 && at < vh
          write(strip, 'visibility', seen ? '' : 'hidden')
          if (seen) write(strip, 'transform', curve(at, part, k, vw, vh))
        })
      })
    }

    // Cutting a screenshot into strips (copying it and laying the copies
    // out) is done while the page is idle, before it reaches the bend, not in
    // the middle of a scroll. Hidden strips are still laid out, so showing them
    // later costs nothing.
    const waiting = new Set<number>()
    let idle: (() => void) | null = null
    const whenIdle = (fn: () => void) => {
      if ('requestIdleCallback' in window) {
        const id = window.requestIdleCallback(fn, { timeout: 400 })
        return () => window.cancelIdleCallback(id)
      }
      const id = setTimeout(fn, 50) // Safari
      return () => clearTimeout(id)
    }
    const cutAhead = () => {
      idle = null
      const [i] = waiting
      if (i === undefined) return
      waiting.delete(i)
      if (on && !cut[i] && blocks[i]) void stripsFor(i).group.offsetHeight // lay them out now
      if (waiting.size) idle = whenIdle(cutAhead)
    }
    const later = (i: number) => {
      waiting.add(i)
      if (!idle) idle = whenIdle(cutAhead)
    }
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(bend)
    }

    const reset = () => {
      idle?.()
      idle = null
      waiting.clear()
      cut.forEach((c) => c?.group.remove())
      cut = []
      written = new WeakMap()
      blocks.forEach((b) => {
        b.style.removeProperty('transform')
        b.style.removeProperty('opacity')
      })
    }
    const measure = () => {
      reset()
      blocks = ([...body.children] as HTMLElement[]).filter((b) => b !== layer)
      boxes = blocks.map((b) => ({ top: b.offsetTop, left: b.offsetLeft, w: b.offsetWidth, h: b.offsetHeight }))
      on = desktop.matches && !reduced.matches
      blocks.forEach((b) => (b.style.transformOrigin = on ? '0 0' : ''))
      if (on && !layer.isConnected) body.append(layer)
      if (!on) layer.remove()
      schedule()
    }

    // the screenshots load in, the window changes size
    const sizes = new ResizeObserver(measure)
    sizes.observe(body)
    sizes.observe(el)
    // a screenshot gets its picture (its space was kept, so nothing resizes):
    // its strips are copied again
    const changes = new MutationObserver((records) => {
      const ours = (n: Node) => n === layer || layer.contains(n)
      const real = records.some((r) =>
        r.type === 'childList' ? !ours(r.target) && ![...r.addedNodes, ...r.removedNodes].every(ours) : !ours(r.target),
      )
      if (!real) return
      cut.forEach((c) => c?.group.remove())
      cut = []
      waiting.clear()
      schedule()
    })
    changes.observe(body, { subtree: true, childList: true, attributes: true, attributeFilter: ['src', 'data-ready'] })
    el.addEventListener('scroll', schedule, { passive: true })
    desktop.addEventListener('change', measure)
    reduced.addEventListener('change', measure)
    measure()

    return () => {
      cancelAnimationFrame(raf)
      sizes.disconnect()
      changes.disconnect()
      el.removeEventListener('scroll', schedule)
      desktop.removeEventListener('change', measure)
      reduced.removeEventListener('change', measure)
      reset()
      layer.remove()
    }
  }, [scroller])
}
