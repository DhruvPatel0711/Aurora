import type { ModelUse } from './api'

const seconds = (ms: number | null) => (ms === null ? '–' : `${(ms / 1000).toFixed(1)} s`)

/** How the AI models did in the last seven days, busiest first. */
export function Usage({ rows }: { rows: ModelUse[] }) {
  if (!rows.length) return <p>No model calls in the last seven days.</p>
  return (
    <div className="au-table" tabIndex={0} role="region" aria-label="Model use">
      <table>
        <thead><tr><th scope="col">Model</th><th scope="col" className="num">Calls</th><th scope="col" className="num">Failed</th><th scope="col" className="num">Tokens</th><th scope="col" className="num">Typical time</th><th scope="col" className="num">Slow</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.model}><td>{r.model.split('/').pop()}</td><td className="num">{r.calls.toLocaleString()}</td><td className="num">{r.failed.toLocaleString()}</td><td className="num">{r.tokens.toLocaleString()}</td><td className="num">{seconds(r.typical_ms)}</td><td className="num">{seconds(r.slow_ms)}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
