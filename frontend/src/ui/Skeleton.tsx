import type { ReactNode } from 'react'

/** Grey lines while something loads; the content fades in at the same place. They wait a moment, so a quick answer never flashes. */
export function SkeletonSwap({ loading, lines, children }: { loading: boolean; lines: number; children?: ReactNode }) {
  return (
    <div className="au-swapbox" data-loading={loading || undefined} aria-busy={loading}>
      <div className="real" inert={loading}>{children}</div>
      {loading && <div className="bones" aria-hidden="true">{Array.from({ length: lines }, (_, i) => <span key={i} />)}</div>}
      <span className="au-sr" role="status">{loading ? 'Loading' : ''}</span>
    </div>
  )
}

/** The shape of the cards that are coming. */
export function SkeletonCards({ count = 1, className }: { count?: number; className?: string }) {
  return (
    <div role="status" className={className}>
      <span className="au-sr">Loading</span>
      {Array.from({ length: count }, (_, i) => <div key={i} className="au-card au-bonecard" aria-hidden="true"><b className="round" /><div><b /><b /></div><b /><b /><b /><b className="block" /></div>)}
    </div>
  )
}
