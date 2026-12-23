import { CATEGORY_SYMBOL, formatValue, rate } from '../engine/format/format'
import type { Scene } from '../engine/schema/types.generated'
import type { HistoryPoint, Value, VariableStore } from '../engine/variables/store'
import { cx } from '../ui/cx'
import { DualMetric, Level, MetricHalf } from '../ui/DualMetric'
import { MetricCard as Card } from '../ui/MetricCard'
import { useStoreVersion, useVariable } from './hooks'

type Overlays = NonNullable<Scene['overlays']>

const TONE: Record<string, string> = { success: 'good', warning: 'warn', critical: 'bad' }
const Rating = ({ of }: { of: ReturnType<typeof rate> }) => of && <span className={cx('au-chip', TONE[of.category])}><span aria-hidden="true">{CATEGORY_SYMBOL[of.category]}</span> {of.label}</span>

/** The last minute, one point a second: enough for a small line, and few steps for the arrow keys. */
export function perSecond(history: readonly HistoryPoint[], window = 60): [number, number][] {
  const from = (history.at(-1)?.[0] ?? 0) - window
  const points = new Map<number, [number, number]>()
  for (let i = history.length - 1; i >= 0 && history[i][0] >= from; i--) {
    const [t, v] = history[i]
    const second = Math.floor(t + 1e-9)
    if (typeof v === 'number' && !points.has(second)) points.set(second, [t, v])
  }
  return [...points.values()].reverse()
}

/** `live`: a simulation writes the values many times a second. */
export function MetricCard({ card, store, live }: { card: NonNullable<Overlays['metricCards']>[number]; store: VariableStore; live?: boolean }) {
  useStoreVersion(store) // the history grows also when the value stays the same
  const value = store.get(card.variableRef)
  const def = store.defs.get(card.variableRef)
  const show = (v: Value) => formatValue(v, card.format, card.precision, card.currency)
  const past = def?.history ? perSecond(store.history(card.variableRef)) : null
  return (
    <Card title={card.label} text={show(value)} live={live} chip={<Rating of={rate(value, card.thresholds)} />}
      unit={value !== null && card.format !== 'seconds' && card.format !== 'percent' && card.format !== 'money' ? def?.unit : undefined}
      line={past ? { points: past.map(([, v]) => v), labels: past.map(([t]) => `${Math.round(t)} s`), format: show, chip: (v) => <Rating of={rate(v, card.thresholds)} /> } : undefined} />
  )
}

type GaugeSpec = NonNullable<Overlays['gauges']>[number]
function GaugeHalf({ gauge, store, marks }: { gauge: GaugeSpec; store: VariableStore; marks: boolean }) {
  const value = useVariable(store, gauge.variableRef)
  const rating = rate(value, gauge.thresholds)
  const share = typeof value === 'number' ? Math.min(1, Math.max(0, (value - gauge.min) / (gauge.max - gauge.min))) : 0
  const percent = `${Math.round(share * 100)}%`
  return (
    <MetricHalf value={value === null ? '—' : percent} chip={<Rating of={rating} />} label={gauge.label}
      bar={<Level share={share} marks={marks} tone={rating?.category} role="meter" aria-label={gauge.label} aria-valuemin={gauge.min} aria-valuemax={gauge.max}
        aria-valuenow={typeof value === 'number' ? value : undefined} aria-valuetext={value === null ? 'unavailable' : `${percent}${rating ? `, ${rating.label}` : ''}`} />} />
  )
}
/** Gauges two to a card: the first with a bar, the second with counted marks. */
export function Gauges({ gauges, store }: { gauges: GaugeSpec[]; store: VariableStore }) {
  const pairs = gauges.flatMap((_, i) => (i % 2 ? [] : [gauges.slice(i, i + 2)]))
  return pairs.map((pair) => <DualMetric key={pair[0].id}>{pair.map((g, i) => <GaugeHalf key={g.id} gauge={g} store={store} marks={i === 1} />)}</DualMetric>)
}

const W = 420
const H = 150
const PAD = { l: 34, r: 8, t: 8, b: 22 }

export function Chart({ chart, store }: { chart: NonNullable<Overlays['charts']>[number]; store: VariableStore }) {
  useStoreVersion(store) // history grows without a change event per point
  const window = chart.windowSeconds ?? 60
  const series = chart.series.map((s) => ({ s, points: store.history(s.variableRef) }))
  const latest = Math.max(0, ...series.map(({ points }) => points.at(-1)?.[0] ?? 0))
  const from = Math.max(0, latest - window)
  const visible = series.map(({ s, points }) => ({
    s,
    points: points.filter(([t, v]) => t >= from && typeof v === 'number') as [number, number][],
  }))
  const values = visible.flatMap(({ points }) => points.map(([, v]) => v))
  const yMin = chart.yMin ?? Math.min(0, ...values)
  const yMax = Math.max(chart.yMax ?? 0, ...values, yMin + 1)
  const x = (t: number) => PAD.l + ((t - from) / (window || 1)) * (W - PAD.l - PAD.r)
  const y = (v: number) => H - PAD.b - ((v - yMin) / (yMax - yMin)) * (H - PAD.t - PAD.b)

  const summary = visible
    .map(({ s, points }) => {
      const last = points.at(-1)?.[1]
      const max = points.length ? Math.max(...points.map(([, v]) => v)) : null
      return last === undefined ? `${s.label}: no data yet` : `${s.label}: now ${formatValue(last, 'decimal', 0)}, highest ${formatValue(max, 'decimal', 0)} in the last ${window} seconds`
    })
    .join('. ')

  return (
    <figure className="chart">
      <figcaption>{chart.title}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${chart.title}. ${summary}`}>
        <line className="axis" x1={PAD.l} y1={H - PAD.b} x2={W - PAD.r} y2={H - PAD.b} />
        <line className="axis" x1={PAD.l} y1={PAD.t} x2={PAD.l} y2={H - PAD.b} />
        <text className="tick" x={PAD.l - 6} y={y(yMax) + 4} textAnchor="end">{Math.round(yMax)}</text>
        <text className="tick" x={PAD.l - 6} y={y(yMin) + 4} textAnchor="end">{Math.round(yMin)}</text>
        <text className="tick" x={PAD.l} y={H - 6}>{Math.round(from)} s</text>
        <text className="tick" x={W - PAD.r} y={H - 6} textAnchor="end">{Math.round(from + window)} s</text>
        {visible.map(({ s, points }, i) => (
          <polyline
            key={s.id}
            className={`line line-${i}`}
            points={stepped(points, x, y)}
            fill="none"
          />
        ))}
        {values.length === 0 && <text className="empty-chart" x={W / 2} y={H / 2} textAnchor="middle">Press Start to draw the line</text>}
      </svg>
      <p className="sr-only">{summary}</p>
    </figure>
  )
}

/** Counts jump from one whole number to the next, so draw steps rather than slopes. */
function stepped(points: [number, number][], x: (t: number) => number, y: (v: number) => number): string {
  const out: string[] = []
  points.forEach(([t, v], i) => {
    if (i > 0) out.push(`${x(t).toFixed(1)},${y(points[i - 1][1]).toFixed(1)}`)
    out.push(`${x(t).toFixed(1)},${y(v).toFixed(1)}`)
  })
  return out.join(' ')
}
