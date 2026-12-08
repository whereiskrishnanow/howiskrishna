import type { CSSProperties } from 'react'
import type { Project } from '../content'

// The same picture stacked several times, each copy blurrier than the last and
// weighted toward a deeper part of the card. Adjacent copies cross-fade, with the
// weights always summing to 1 (they add up via plus-lighter), so the blur grows
// from a crisp top edge, all the way down the card, into a soft glow below it.
// The cross-fades are eased (smoothstep, not straight lines), so there is no
// visible seam where one copy takes over from the next.
// Depths and blur radii are fractions of the card height.
// More copies make a smoother blur but cost more to draw: every copy is a
// masked, blended layer the size of the card and its glow, and 8 of them held
// the GPU to about 30fps while the home page's row of cards moved.
const STEPS = 6
const MAX_BLUR = 0.17 // blur radius of the deepest copy
// How fast the blur builds: above 1 it starts gently, so the top of the card
// stays close to sharp for a while before the glow takes over.
const BLUR_CURVE = 1.6
// The blur at the very top of the card, in px. Copies whose own blur is less
// get their picture blurred up to it. That's done inside the frame, so the
// card's edge keeps its own, lighter softness (--edge-blur, about 1.3px).
const TOP_BLUR = 10
// The card height those px are worked out for: a 1440px-wide screen. Bigger
// or smaller cards come out a little blurrier or sharper at the top.
const NOMINAL_H = 326
const EDGE_BLUR = 1.35 // --edge-blur at that size
// Two blurs one over the other add up as the root of the sum of squares; the
// picture blur that brings a copy up to TOP_BLUR.
const fillFor = (blur: number) => {
  const own = EDGE_BLUR + blur * NOMINAL_H
  return own < TOP_BLUR ? `${Math.sqrt(TOP_BLUR ** 2 - own ** 2).toFixed(2)}px` : undefined
}
const REACH = 1 // the deepest copy takes over at the card's bottom edge

// Where copy n is at full strength, as a fraction of the card height.
const peak = (n: number) => REACH * (n / (STEPS - 1)) ** 1.15
// Each copy is drawn only over the band where it shows (from the previous
// copy's peak to the next one's), not over the whole card and glow: a copy's
// cost is its area, so this is what makes 6 of them affordable. A depth, as a
// fraction of the card height, measured within that band: from the top of the
// glow box (which starts --edge-room above the card), less the band's own top.
const at = (f: number) => `calc(var(--edge-room) + var(--h) * ${f.toFixed(4)} - var(--slice-top))`
const slice = (f: number) => `calc(var(--edge-room) + var(--h) * ${f.toFixed(4)})`
// Smoothstep, sampled: the eased cross-fade from one copy to the next.
const EASE = [0, 0.25, 0.5, 0.75, 1]
const smooth = (t: number) => t * t * (3 - 2 * t)
const fade = (from: number, to: number, rising: boolean) =>
  EASE.map((t) => {
    const a = rising ? smooth(t) : 1 - smooth(t)
    return `rgb(0 0 0 / ${a.toFixed(3)}) ${at(from + (to - from) * t)}`
  })

const LAYERS = Array.from({ length: STEPS }, (_, i) => {
  const stops = [
    ...(i === 0 ? ['#000 0'] : fade(peak(i - 1), peak(i), true)),
    ...(i === STEPS - 1 ? [] : fade(peak(i), peak(i + 1), false)),
  ]
  const blur = MAX_BLUR * (i / (STEPS - 1)) ** BLUR_CURVE
  return {
    blur: blur.toFixed(4),
    fill: fillFor(blur),
    // how far this copy leans with the cursor (see useBlurTail): the crisp top
    // stays put, the soft tail swings
    lean: ((i / (STEPS - 1)) ** 1.2).toFixed(3),
    mask: `linear-gradient(to bottom, ${stops.join(', ')})`,
    // the band: the top copy starts at the very top, the deepest runs to the bottom
    top: i === 0 ? '0px' : slice(peak(i - 1)),
    bottom: i === STEPS - 1 ? undefined : slice(peak(i + 1)),
  }
})

// The image drifts slowly inside a fixed frame. Every copy runs the same
// animation, so the stack stays aligned while the colors shift under the blur.
function Frame({
  project,
  className,
  style,
  fill,
}: {
  project: Pick<Project, 'image' | 'tint'>
  className: string
  style?: CSSProperties
  fill?: string
}) {
  return (
    <span className={className} style={{ backgroundColor: project.tint, ...style }}>
      <img
        className="media-img"
        src={project.image}
        alt=""
        decoding="async"
        draggable={false}
        style={fill ? { filter: `blur(${fill})` } : undefined}
      />
      {/* Solid white/black that fades in over the picture while the card is active. */}
      <span className="media-solid" />
    </span>
  )
}

/**
 * A picture shown with the progressive blur: a soft top edge melting into a glow.
 * Size it with --h (and a width) on an ancestor.
 */
export function BlurMedia({ project }: { project: Pick<Project, 'image' | 'tint'> }) {
  return (
    <span className="media" aria-hidden="true">
      <span className="media-glow">
        {LAYERS.map((layer, i) => (
          <span
            key={i}
            className="media-layer"
            style={
              {
                maskImage: layer.mask,
                '--slice-top': layer.top,
                ...(layer.bottom && { '--slice-bottom': layer.bottom }),
              } as CSSProperties
            }
          >
            <Frame
              project={project}
              className="media-frame"
              fill={layer.fill}
              style={{ '--blur': layer.blur, '--lean': layer.lean } as CSSProperties}
            />
          </span>
        ))}
      </span>
    </span>
  )
}
