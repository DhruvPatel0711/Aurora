import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

/** An empty page: what will be here, one line saying what fills it, and the action that does. */
export function EmptyState({ icons, title, children, action }: { icons: [LucideIcon, LucideIcon, LucideIcon]; title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="au-empty" role="status">
      <div className="au-fan" aria-hidden="true">{icons.map((Icon, i) => <span key={i}><Icon size={20} /></span>)}</div>
      <h2>{title}</h2><p>{children}</p>{action}
    </section>
  )
}
