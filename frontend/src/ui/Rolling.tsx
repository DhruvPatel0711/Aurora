import { vars } from './cx'

/** Digits that roll to their next value. */
export function Rolling({ text }: { text: string }) {
  return (
    <span className="au-rolling"><span className="au-sr">{text}</span>
      <span aria-hidden="true">{[...text].map((c, i) => (/[0-9]/.test(c) ? <span key={text.length - i} className="au-digit" style={vars({ '--d': c })}><span>{[...'0123456789'].map((d) => <i key={d}>{d}</i>)}</span></span> : <span key={text.length - i}>{c}</span>))}</span>
    </span>
  )
}
