import { Fragment, type ReactNode } from 'react'

/** An answer being read aloud, with the sentence being said marked. `now` is the marked one, or -1. */
export function AnswerPlayer({ title, controls, sentences, now }: { title: string; controls?: ReactNode; sentences: string[]; now: number }) {
  return (
    <div className="au-reading" role="group" aria-label={title}>
      {controls && <div className="au-player bare">{controls}</div>}
      {/* a voice is already saying these words: a screen reader must not say them too */}
      <p aria-live="off">{sentences.map((s, i) => <Fragment key={i}><span className="au-said" aria-current={i === now || undefined}>{s}</span> </Fragment>)}</p>
    </div>
  )
}
