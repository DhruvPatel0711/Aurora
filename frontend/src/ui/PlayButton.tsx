import { Pause, Play } from 'lucide-react'
import type { ButtonHTMLAttributes } from 'react'

/** Play and Pause in one place. */
export function PlayButton({ playing, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { playing: boolean }) {
  return (
    <button type="button" className="au-btn primary au-round" aria-label={playing ? 'Pause' : 'Play'} {...rest}>
      <span className="au-swap" data-on={playing || undefined}><Play size={17} fill="currentColor" aria-hidden="true" /><Pause size={17} fill="currentColor" aria-hidden="true" /></span>
    </button>
  )
}
