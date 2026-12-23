import { ArrowRight } from 'lucide-react'
import type { ReactNode } from 'react'

/** A link with a picture of what it opens. */
export function BoardCard({ title, text, when, picture, href }: { title: string; text?: string; when?: string; picture: ReactNode; href: string }) {
  return (
    <a className="au-board" href={href}>
      <span className="au-board-pic" aria-hidden="true">{picture}</span>
      <span className="au-board-text"><strong>{title}</strong>{text && <span className="au-board-about">{text}</span>}<small>{when}<span>Open<ArrowRight size={14} aria-hidden="true" /></span></small></span>
    </a>
  )
}
