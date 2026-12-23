import { Select } from '../ui/Select'
import katex from 'katex'
import 'katex/dist/katex.min.css'
import { useMemo, useState } from 'react'
import { compileCurve, fillTemplate, tableRows } from '../engine/math/curve'
import type { Scene } from '../engine/schema/types.generated'
import { formatValue } from '../engine/format/format'
import type { VariableStore } from '../engine/variables/store'
import { NumberInput } from './Controls'
import { NumberBox } from '../ui/NumberField'
import { Slider } from '../ui/Slider'
import { useStoreVersion, useVariable } from './hooks'
import { Button } from '../ui/Button'

type Overlays = NonNullable<Scene['overlays']>

const fmt = (n: number | null) => (n === null ? '—' : String(Number(n.toFixed(3))))

/** An equation with its numbers filled in live, typeset with KaTeX. */
export function EquationView({ eq, store }: { eq: NonNullable<Overlays['equations']>[number]; store: VariableStore }) {
  useStoreVersion(store)
  const latex = fillTemplate(eq.template, (n) => store.get(n) ?? undefined)
  const html = useMemo(() => katex.renderToString(latex, { throwOnError: false, trust: false, displayMode: true }), [latex])
  return (
    <div className="equation">
      {eq.label && <div className="metric-label">{eq.label}</div>}
      {/* KaTeX output includes MathML, which screen readers read */}
      <div dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  )
}

export function ValueTable({ table, scene, store }: { table: NonNullable<Overlays['tables']>[number]; scene: Scene; store: VariableStore }) {
  useStoreVersion(store)
  const source = scene.overlays?.plots?.flatMap((p) => p.curves).find((c) => c.id === table.curve)
  const expression = source?.expression
  const label = source?.label
  const curve = useMemo(() => (expression ? compileCurve(expression) : null), [expression])
  if (!curve) return null
  // rows beyond the chart's own range (counts past n tries, years past the horizon) are left out
  const plot = scene.overlays?.plots?.find((p) => p.curves.some((c) => c.id === table.curve))
  const at = (v: number | string | undefined) => (typeof v === 'number' ? v : typeof v === 'string' ? store.get(v) : null)
  const lo = at(plot?.xMin)
  const hi = at(plot?.xMax)
  const rows = tableRows(curve, (n) => store.get(n) ?? undefined, table.xs).filter(
    (r) => (typeof lo !== 'number' || r.x >= lo) && (typeof hi !== 'number' || r.x <= hi),
  )
  return (
    <table className="value-table">
      <caption>{table.title}</caption>
      <thead><tr><th scope="col">{table.xLabel ?? 'x'}</th><th scope="col">{label ?? 'y'}</th></tr></thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.x}>
            <td>{fmt(r.x)}</td>
            <td>{r.y === null ? <span title="not defined here">undefined</span> : table.format ? formatValue(r.y, table.format, table.precision ?? 2, table.currency) : fmt(r.y)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

const STORE_KINDS = ['slider', 'number', 'choice', 'point']

/** Inputs straight on the variables (no clock to pause): sliders, number boxes, pick lists and coordinate pairs. */
export function StoreControls({ controls, store }: { controls: NonNullable<Overlays['controls']>; store: VariableStore }) {
  const mine = controls.filter((c) => STORE_KINDS.includes(c.kind))
  if (mine.length === 0) return null
  return (
    <div className="controls">
      {mine.map((c) => (c.kind === 'point' ? <PointControl key={c.id} control={c} store={store} /> : <StoreControl key={c.id} control={c} store={store} />))}
    </div>
  )
}

const show = (def: NonNullable<ReturnType<VariableStore['defs']['get']>>, value: unknown) =>
  typeof value === 'number' ? formatValue(value, def.type === 'integer' ? 'integer' : 'decimal', def.constraints?.step && def.constraints.step < 1 ? 1 : 0) : '—'

/** Type an x and a y; both are applied together when you press Enter or the button. */
function PointControl({ control, store }: { control: NonNullable<Overlays['controls']>[number]; store: VariableStore }) {
  const [xId, yId] = control.variableRefs ?? []
  const xDef = store.defs.get(xId)
  const yDef = store.defs.get(yId)
  const x = useVariable(store, xId)
  const y = useVariable(store, yId)
  const [text, setText] = useState<{ x?: string; y?: string }>({})
  const [refused, setRefused] = useState<string | null>(null)
  if (!xDef || !yDef) return null
  const apply = () => {
    const results = [store.set(xId, text.x ?? String(x), { paused: true }), store.set(yId, text.y ?? String(y), { paused: true })]
    const bad = results.find((r) => !r.ok)
    setRefused(bad && !bad.ok ? bad.message : null)
    if (!bad) setText({})
  }
  const field = (axis: 'x' | 'y', id: string, def: typeof xDef, value: unknown) => (
    <span className="coord">
      <span aria-hidden="true">{axis}</span>
      <NumberBox label={`${control.label}, ${axis}`} aria-label={`${control.label}, ${axis}`} onNudge={(n) => setText((t) => ({ ...t, [axis]: String(n) }))} min={def.constraints?.min} max={def.constraints?.max} step={def.constraints?.step ?? 'any'}
        value={text[axis] ?? (typeof value === 'number' ? String(Number(value.toFixed(4))) : '')}
        onChange={(e) => setText((t) => ({ ...t, [axis]: e.target.value }))}
        onKeyDown={(e) => { if (e.key === 'Enter') apply() }} data-id={id} />
    </span>
  )
  return (
    <div className="control point-control" role="group" aria-label={control.label}>
      <span className="control-label">{control.label} <span className="control-value">({show(xDef, x)}, {show(yDef, y)})</span></span>
      <div className="coords">
        {field('x', xId, xDef, x)}
        {field('y', yId, yDef, y)}
        <Button onClick={apply}>Set point</Button>
      </div>
      {refused && <p className="hint warn" role="alert">{refused}</p>}
    </div>
  )
}

function StoreControl({ control, store }: { control: NonNullable<Overlays['controls']>[number]; store: VariableStore }) {
  const id = control.variableRef!
  const def = store.defs.get(id)
  const value = useVariable(store, id)
  const [refused, setRefused] = useState<string | null>(null)
  if (!def) return null
  const change = (raw: string) => {
    const r = store.set(id, raw, { paused: true })
    setRefused(r.ok ? null : r.message)
  }
  return (
    <div className="control">
      {control.kind !== 'choice' && (
        <label htmlFor={control.id}>
          {control.label}
          <span className="control-value">{show(def, value)}</span>
        </label>
      )}
      {control.kind === 'choice' ? (
        <Select label={control.label} value={String(value)} onChange={change} options={[
          ...(control.options?.some((o) => o.value === value) ? [] : [{ id: String(value), label: `Custom (${show(def, value)})` }]),
          ...(control.options ?? []).map((o) => ({ id: String(o.value), label: o.label })),
        ]} />
      ) : control.kind === 'slider' ? (
        <Slider
          id={control.id}
          min={def.constraints?.min}
          max={def.constraints?.max}
          step={def.constraints?.step ?? 'any'}
          value={typeof value === 'number' ? value : (def.constraints?.min ?? 0)}
          onChange={(e) => change(e.target.value)}
        />
      ) : (
        <NumberInput id={control.id} label={control.label} def={def} value={value} onCommit={change} />
      )}
      {(refused ?? def.description) && <p className={refused ? 'hint warn' : 'hint'}>{refused ?? def.description}</p>}
    </div>
  )
}
