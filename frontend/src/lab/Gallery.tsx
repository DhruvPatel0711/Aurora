import { useEffect, useState } from 'react'
import { Binary, Calculator, FlaskConical, GitFork, Leaf, LineChart, Network, Sigma, Trash2, type LucideIcon } from 'lucide-react'
import { LAB_SCENES, type LabSceneName } from './scenes'
import { BoardCard } from '../ui/BoardCard'
import { ErrorNote } from '../ui/ErrorNote'
import { SkeletonCards } from '../ui/Skeleton'
import { deleteWithUndo } from '../ui/Toast'

const KIT_ICON: Record<string, LucideIcon> = { Systems: Network, Mathematics: Sigma, Algorithms: Binary, Mixed: FlaskConical, Science: Leaf }
const SCENE_ICON: Partial<Record<LabSceneName, LucideIcon>> = { quadratic: LineChart, dijkstra: GitFork, sip: Calculator, binomial: Calculator }

/** Every scene the engine can draw, as cards. The same blocks the tutor composes in chat. */
type Saved = { id: string; title: string; kit: string; objectives: string[] }

/** The visuals the tutor built for you in chat, kept so they can be opened again without waiting. */
function YourScenes() {
  const [items, setItems] = useState<Saved[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = () => fetch('/api/scenes').then((r) => (r.ok ? r.json() : Promise.reject(new Error(`scenes: ${r.status}`)))).then((all: Saved[]) => { setItems(all); setError(null) }).catch((e) => setError(String(e.message ?? e)))
  useEffect(() => { void load() }, [])
  return (
    <section aria-label="Your visuals">
      <h2>Your visuals</h2>
      {error && <ErrorNote message={error} onRetry={load} />}
      {!items && !error && <SkeletonCards count={3} className="boards-grid" />}
      {items?.length === 0 && <p className="hint">What the tutor draws for you in chat is kept here.</p>}
      <ul className="boards-grid">
        {items?.map((s) => (
          <li key={s.id}>
            <BoardCard href={`#/lab/saved/${s.id}`} title={s.title} text={s.objectives[0] ?? s.kit} picture={<Sigma size={32} strokeWidth={1.25} />} />
            <button type="button" className="remove" aria-label={`Delete ${s.title}`} onClick={() => deleteWithUndo(`"${s.title}" deleted`, () => setItems((all) => all?.filter((x) => x.id !== s.id) ?? null), () => void load(), () => fetch(`/api/scenes/${s.id}`, { method: 'DELETE' }).then((r) => { if (!r.ok) throw new Error(String(r.status)) }))}>
              <Trash2 size={14} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function Gallery() {
  const kits = [...new Set(Object.values(LAB_SCENES).map((s) => s.kit))]
  return (
    <main className="gallery">
      
      <h1>Visuals</h1>
      <p className="hint">Hand-made examples of what the tutor can draw for you. In chat it builds new ones from the same parts, for whatever you ask.</p>
      <YourScenes />
      {kits.map((kit) => (
        <section key={kit} aria-label={kit}>
          <h2>{kit}</h2>
          <ul className="boards-grid">
            {(Object.keys(LAB_SCENES) as LabSceneName[]).filter((k) => LAB_SCENES[k].kit === kit).map((k) => {
              const Icon = SCENE_ICON[k] ?? KIT_ICON[kit]
              return (
                <li key={k}>
                  <BoardCard href={LAB_SCENES[k].href} title={LAB_SCENES[k].label} text={LAB_SCENES[k].blurb} picture={<Icon size={32} strokeWidth={1.25} />} />
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </main>
  )
}
