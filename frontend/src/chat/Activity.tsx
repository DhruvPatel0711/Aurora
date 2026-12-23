import { Chain } from '../ui/Chain'
import type { ActivityStep } from './socket'

const LABEL: Record<string, string> = {
  tutor: 'Aurora',
  researcher: 'Researcher',
  assessor: 'Assessor',
}

/** What the agents did for this reply: in the open while they work, then folded so it never gets in the way. */
export function Activity({ steps, live }: { steps: ActivityStep[]; live?: boolean }) {
  return (
    <Chain steps={steps.map((s) => ({ title: s.text, detail: LABEL[s.agent] ?? s.agent }))} at={live ? steps.length - 1 : steps.length} folded={!live}
      title={live ? 'Thinking it through' : `Thought in ${steps.length} step${steps.length === 1 ? '' : 's'}`} />
  )
}
