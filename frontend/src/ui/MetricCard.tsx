import type { LucideIcon } from 'lucide-react'
import { useState, type PointerEvent, type ReactNode } from 'react'
import { vars } from './cx'
import { Rolling } from './Rolling'

type Line = { points: number[]; labels: string[]; format: (n: number) => string; chip?: (n: number) => ReactNode }

/** A number with its rating and, where there is a past, a line to read by pointer, touch or arrow keys.
 *  It shows the newest point until the learner points at another. `live`: it changes many times a second, so digits do not roll. */
export function MetricCard({ title, icon: Icon, text, unit, chip, line, live }: { title: string; icon?: LucideIcon; text: string; unit?: string; chip?: ReactNode; line?: Line; live?: boolean }) {
  const [picked, setPicked] = useState<number | null>(null)
  const points = line?.points ?? []
  const last = points.length - 1
  const drawn = last > 0
  const at = picked === null ? last : Math.min(picked, last)
  const old = drawn && at < last
  const shown = old ? line!.format(points[at]) : text
  const low = Math.min(...points)
  const high = Math.max(...points)
  const y = (n: number) => 92 - ((n - low) / (high - low || 1)) * 80
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${(i / last) * 100} ${y(p)}`).join('')
  const scrub = (e: PointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const i = Math.min(last, Math.max(0, Math.round(((e.clientX - r.left) / r.width) * last)))
    setPicked(i === last ? null : i)
  }
  return (
    <div className="au-card au-metric" data-line={line ? '' : undefined}>
      <div className="au-metric-head">{Icon && <Icon size={16} aria-hidden="true" />}<span>{title}</span>{drawn && <small>{line!.labels[at]}</small>}</div>
      <div className="au-metric-value">
        <span className="au-metric-number" aria-label={`${title}: ${shown}`}>{live ? shown : <Rolling text={shown} />}{unit && <small> {unit}</small>}</span>
        {old && line!.chip ? line!.chip(points[at]) : chip}
      </div>
      {line && (drawn ? (
        <>
          <div className="au-spark" onPointerMove={scrub} onPointerLeave={() => setPicked(null)} style={vars({ '--x': at / last, '--y': y(points[at]) / 100 })}>
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path className="area" d={`${path}L100 100L0 100Z`} /><path className="line" d={path} /></svg>
            <span className="au-dot" aria-hidden="true" />
            <input type="range" min={0} max={last} value={at} aria-label={`${title}, over time`} aria-valuetext={`${line.labels[at]}, ${shown}`} onChange={(e) => { const i = Number(e.target.value); setPicked(i >= last ? null : i) }} onBlur={() => setPicked(null)} />
          </div>
          <div className="au-metric-foot" aria-hidden="true"><small>{line.labels[0]}</small><small>{line.labels[last]}</small></div>
        </>
      ) : <><div className="au-spark none"><small>The line starts when it runs.</small></div><div className="au-metric-foot"><small>&nbsp;</small></div></>)}
    </div>
  )
}
