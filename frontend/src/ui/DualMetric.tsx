import type { HTMLAttributes, ReactNode } from 'react'

/** One or two numbers in one card, each with its own bar. */
export const DualMetric = ({ head, children }: { head?: ReactNode; children: ReactNode }) => (
  <div className="au-card au-dual">{head && <div className="au-dual-head">{head}</div>}<div className="au-dual-halves">{children}</div></div>
)
export const MetricHalf = ({ value, chip, label, bar, children }: { value: ReactNode; chip?: ReactNode; label: string; bar: ReactNode; children?: ReactNode }) => (
  <div><div className="au-metric-value"><span className="au-metric-number">{value}</span>{chip}</div><p>{label}</p>{bar}{children}</div>
)

const MARKS = 24
type LevelProps = HTMLAttributes<HTMLDivElement> & { share: number; marks?: boolean; tone?: string }
/** How full something is, from 0 to 1: a bar, or counted marks. The role and its values come from the caller. */
export function Level({ share, marks, tone, ...aria }: LevelProps) {
  return (
    <div className={marks ? 'au-ticks' : 'au-progress'} data-tone={tone} {...aria}>
      {marks ? Array.from({ length: MARKS }, (_, i) => <i key={i} data-on={i < Math.round(share * MARKS) || undefined} />) : <span style={{ transform: `scaleX(${share})` }} />}
    </div>
  )
}
