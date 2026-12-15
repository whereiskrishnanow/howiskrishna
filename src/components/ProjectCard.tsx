import { useEffect, useRef, type CSSProperties } from 'react'
import type { Project } from '../content'
import { BlurMedia } from './BlurMedia'
import { Scramble } from './Scramble'
import { navigate } from '../hooks/useRoute'
import { bringForward } from '../hooks/useSmoothScroll'
import { warmCaseStudy } from '../caseStudies'
import { cardPalette } from '../lib/halo'

type Props = {
  project: Project
  index: number
  active: boolean
  onActivate: (id: string) => void
  onDeactivate: (id: string) => void
}

export function ProjectCard({ project, index, active, onActivate, onDeactivate }: Props) {
  const ref = useRef<HTMLLIElement>(null)

  // Only animate cards that are on screen (or about to be); there are a lot of
  // blurred layers. Separately, mark a card "seen" once it is properly in view:
  // that plays its reveal (styles.css, "Entrance" and the mobile lightning bar).
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const near = new IntersectionObserver(([entry]) => el.toggleAttribute('data-onscreen', entry.isIntersecting), {
      rootMargin: '200px',
    })
    const seen = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return
        el.setAttribute('data-seen', '')
        seen.disconnect()
      },
      { threshold: 0.15 },
    )
    near.observe(el)
    seen.observe(el)
    return () => {
      near.disconnect()
      seen.disconnect()
    }
  }, [])

  return (
    <li
      ref={ref}
      className="project"
      data-id={project.id}
      data-active={active || undefined}
      style={{ '--i': index } as CSSProperties}
    >
      <a
        className="project-link"
        href={project.href}
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
          e.preventDefault()
          // a card further back in the stack comes to the front first; the
          // front card opens
          if (bringForward(index)) return
          onDeactivate(project.id)
          // the page opens in a halo spreading from the click (from a key
          // press, with no pointer position, from the middle of the card)
          const box = e.currentTarget.querySelector('.media')!.getBoundingClientRect()
          const at =
            e.detail === 0 ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } : { x: e.clientX, y: e.clientY }
          // in the card's own colours
          const palette = cardPalette(e.currentTarget.querySelector<HTMLImageElement>('.media-img'), project.tint)
          navigate(project.href, project.id, { from: { ...at, palette } })
        }}
        // Mouse and pen only: on touch the tap just follows the link.
        onPointerEnter={(e) => {
          warmCaseStudy(project.id)
          if (e.pointerType !== 'touch') onActivate(project.id)
        }}
        onPointerLeave={(e) => e.pointerType !== 'touch' && onDeactivate(project.id)}
        onFocus={(e) => {
          warmCaseStudy(project.id)
          if (!e.currentTarget.matches(':focus-visible')) return
          onActivate(project.id)
          bringForward(index) // tabbing through the stack brings each card forward
        }}
        onBlur={() => onDeactivate(project.id)}
      >
        <span className="project-head">
          <span className="project-text">
            <span className="project-title-row">
              <h2 className="project-title">{project.title}</h2>
            </span>
            <span className="project-desc">
              <Scramble text={project.description} active={active} delay={60} duration={500} />
            </span>
          </span>
        </span>
        <BlurMedia project={project} />
      </a>
    </li>
  )
}
