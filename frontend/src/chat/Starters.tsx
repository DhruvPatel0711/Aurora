import { Binary, GitFork, LineChart, Network, type LucideIcon } from 'lucide-react'
import { HomePreview } from './HomePreview'

/** Ways to start, shown under the message box. Picking one writes it there, to change or send. */
export const STARTERS: { icon: LucideIcon; label: string; text: string }[] = [
  { icon: Network, label: 'How a DNS lookup works', text: 'Show me how a DNS lookup works.' },
  { icon: LineChart, label: 'Quadratic functions', text: 'Let me play with quadratic functions on a graph.' },
  { icon: Binary, label: 'Merge sort', text: 'Show me how merge sort works step by step.' },
  { icon: GitFork, label: "Dijkstra's shortest path", text: "Show me how Dijkstra's shortest path algorithm works." },
]

/** The home screen: a question and one working graph. */
export function Starters() {
  return (
    <section className="starters" aria-label="Start here">
      <div className="starters-text">
        <h1>What would you like to understand?</h1>
        <p className="lede">Ask anything. The tutor can draw it, run it and let you step through it.</p>
      </div>
      <HomePreview />
    </section>
  )
}
