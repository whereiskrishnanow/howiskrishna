import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { contacts, intro, projects } from '../content'
import { useActiveProject } from '../hooks/useActiveProject'
import { HOVER_EVENT, useSmoothScroll } from '../hooks/useSmoothScroll'
import { useBlurTail } from '../hooks/useBlurTail'
import { useBlurDepth } from '../hooks/useBlurDepth'
import { useGlCards } from '../hooks/useGlCards'
import { Backdrop } from './Backdrop'
import { ProjectCard } from './ProjectCard'
import { Scramble } from './Scramble'
import { warmCaseStudy } from '../caseStudies'

// The entrance (text decoding, cards rising in) plays on the first visit
// only; coming back from a case study, the page is simply there.
let visited = false

export function HomePage() {
  const [firstVisit] = useState(() => !visited)
  useLayoutEffect(() => {
    visited = true
    const root = document.documentElement
    root.classList.toggle('home-again', !firstVisit) // styles.css, "Entrance"
    return () => root.classList.remove('home-again')
  }, [firstVisit])
  useSmoothScroll()
  const { activeId, ink, activate, deactivate, clear } = useActiveProject(projects)
  // The stack moves under the cursor: whichever card is under it takes the
  // hover (and the backdrop), while scrolling as much as at rest.
  useEffect(() => {
    const onHover = (e: Event) => {
      const id = (e as CustomEvent<string | null>).detail
      if (id) {
        warmCaseStudy(id)
        activate(id)
        return
      }
      // no card under the cursor: back to a card focused from the keyboard, if any
      const focused = document.querySelector('.project-link:focus-visible')?.closest<HTMLElement>('.project')
      if (focused?.dataset.id) activate(focused.dataset.id)
      else clear()
    }
    window.addEventListener(HOVER_EVENT, onHover)
    return () => window.removeEventListener(HOVER_EVENT, onHover)
  }, [activate, clear])
  const projectsRef = useRef<HTMLUListElement>(null)
  useBlurTail(projectsRef)
  useBlurDepth(projectsRef)
  const glRef = useRef<HTMLDivElement>(null)
  useGlCards(glRef, projectsRef)

  // "Mail" copies the address too (and still opens the mail app if there is
  // one), with a short note to say so.
  const [copied, setCopied] = useState<string | null>(null)
  const toastTimer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(toastTimer.current), [])
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      return // no clipboard access: the mail app still opens
    }
    setCopied(text)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setCopied(null), 2600)
  }

  return (
    <>
      <Backdrop projects={projects} activeId={activeId} ink={ink} />

      <main className="track">
        <section className="cards">
          <div className="cards-pin">
            {/* the cards' pictures, drawn with WebGL on desktop (useGlCards) */}
            <div ref={glRef} className="cards-gl" aria-hidden="true" />

            {/* first in the stack, in front until you scroll (useSmoothScroll) */}
            <header className="intro">
              <h1 className="intro-title">{intro.title}</h1>
              <p className="intro-summary">
                <Scramble text={intro.summary} active={firstVisit} delay={200} duration={1200} />
              </p>
            </header>
            <ul ref={projectsRef} className="projects" aria-label="Selected work">
              {projects.map((project, i) => (
                <ProjectCard
                  key={project.id}
                  project={project}
                  index={i}
                  active={project.id === activeId}
                  onActivate={activate}
                  onDeactivate={deactivate}
                />
              ))}
            </ul>

            {/* centred at the foot of the cards' screen, the whole way along */}
            <nav className="contact" aria-label="Contact">
              <ul>
                {contacts.map((c, i) => (
                  <li key={c.label}>
                    <a
                      href={c.href}
                      {...(c.external && { target: '_blank', rel: 'noreferrer' })}
                      onClick={c.copy ? () => copy(c.copy!) : undefined}
                    >
                      {/* decodes just after the intro text, one link after another */}
                      <Scramble text={c.label} active={firstVisit} delay={500 + i * 120} duration={600} />
                    </a>
                  </li>
                ))}
              </ul>
              <p className="contact-toast" role="status" data-show={copied ? '' : undefined}>
                {copied && (
                  <>
                    Email copied <span aria-hidden="true">·</span> {copied}
                  </>
                )}
              </p>
            </nav>
          </div>
        </section>
      </main>
    </>
  )
}
