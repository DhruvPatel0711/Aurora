import { Check, ChevronDown } from 'lucide-react'
import { useId, useState } from 'react'
import { vars } from './cx'

const Wave = ({ text }: { text: string }) => <span className="au-wave"><span className="au-sr">{text}</span><span aria-hidden="true">{[...text].map((c, i) => <i key={i} style={vars({ '--k': i })}>{c}</i>)}</span></span>

export type ChainStep = { title: string; detail?: string }
/** The steps behind an answer, under one line that folds them. `at` is the step being worked on, which has a wave
 *  over it; `steps.length` when all are done. */
export function Chain({ steps, at, title, folded = false }: { steps: ChainStep[]; at: number; title: string; folded?: boolean }) {
  const [open, setOpen] = useState(!folded)
  const id = useId()
  return (
    <div className="au-activity" data-open={open || undefined}>
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>{at >= steps.length ? title : <Wave text={title} />}<ChevronDown className="au-turn" size={15} aria-hidden="true" /></button>
      <div className="au-fold" id={id} inert={!open}><div><ol className="au-chain">{steps.map((s, i) => (
        <li key={i} data-state={i < at ? 'done' : i === at ? 'now' : 'next'}>
          <span className="au-chain-mark">{i < at ? <Check size={13} role="img" aria-label="Done" /> : <span aria-hidden="true">{i + 1}</span>}</span>
          <div>{i === at ? <Wave text={s.title} /> : s.title}{i <= at && s.detail && <small>{s.detail}</small>}</div>
        </li>
      ))}</ol></div></div>
    </div>
  )
}
