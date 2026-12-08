import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { contacts, intro, projects } from '../content'
import { useActiveProject } from '../hooks/useActiveProject'
import { useSmoothScroll } from '../hooks/useSmoothScroll'
import { useBlurTail } from '../hooks/useBlurTail'
import { useBlurDepth } from '../hooks/useBlurDepth'
import { useGlCards } from '../hooks/useGlCards'
import { Backdrop } from './Backdrop'
import { ProjectCard } from './ProjectCard'
import { Scramble } from './Scramble'

// The entrance (text decoding, cards sliding in) plays on the first visit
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
  const { activeId, ink, activate, deactivate } = useActiveProject(projects)
  const projectsRef = useRef<HTMLUListElement>(null)
  useBlurTail(projectsRef)
  useBlurDepth(projectsRef)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  useGlCards(canvasRef, projectsRef)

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
        <header className="intro">
          <h1 className="intro-title">{intro.title}</h1>
          <p className="intro-summary">
            <Scramble text={intro.summary} active={firstVisit} delay={200} duration={1200} />
          </p>
        </header>

        <section className="cards">
          <div className="cards-pin">
            {/* the cards' pictures, drawn with WebGL on desktop (useGlCards) */}
            <canvas ref={canvasRef} className="cards-gl" aria-hidden="true" />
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
