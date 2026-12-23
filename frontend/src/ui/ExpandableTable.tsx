import { ArrowLeft, ArrowRight, ChevronRight, Search } from 'lucide-react'
import { Fragment, useState, type ReactNode } from 'react'
import { IconButton } from './IconButton'
import { useSorted, type Column, type Row, type Sort } from './useSorted'

type Props<R> = {
  caption: string
  note?: string
  columns: Column<R>[] // the first one names the row
  rows: R[]
  rowId?: (r: R) => string // needed when two rows can have the same name
  words?: (r: R) => string // what the search looks through
  sort?: Sort
  detail: (r: R) => ReactNode
  action?: (r: R) => ReactNode // a button at the end of the row
  size?: number
}
/** Search, sort, pages, and rows that open. */
export function ExpandableTable<R extends Row>({ caption, note, columns, rows, rowId, words, sort, detail, action, size = 5 }: Props<R>) {
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const [open, setOpen] = useState<string[]>([])
  const nameOf = (r: R) => String(r[columns[0].key])
  const found = rows.filter((r) => (words?.(r) ?? columns.map((c) => r[c.key]).join(' ')).toLowerCase().includes(query.trim().toLowerCase()))
  const { sorted, heads, cells } = useSorted(columns, found, sort, () => setPage(0))
  const pages = Math.max(1, Math.ceil(found.length / size))
  const at = Math.min(page, pages - 1)
  // a long list of pages keeps the first, the last and the ones around this one
  const near = Array.from({ length: pages }, (_, i) => i).filter((i) => i === 0 || i === pages - 1 || Math.abs(i - at) <= 1)
  return (
    <div className="au-bigtable">
      <label className="au-find au-search"><Search size={16} aria-hidden="true" /><input type="search" placeholder="Search" aria-label={`Search: ${caption}`} value={query} onChange={(e) => { setQuery(e.target.value); setPage(0) }} /></label>
      <div className="au-table" tabIndex={0} role="region" aria-label={caption}>
        <table>
          <caption>{caption}{note && <small>{note}</small>}</caption>
          <thead><tr><th scope="col"><span className="au-sr">Open</span></th>{heads}{action && <th scope="col"><span className="au-sr">Actions</span></th>}</tr></thead>
          <tbody>
            {sorted.slice(at * size, (at + 1) * size).map((r) => {
              const name = nameOf(r)
              const id = rowId?.(r) ?? name
              const on = open.includes(id)
              return (
                <Fragment key={id}>
                  <tr><td className="au-open" data-open={on || undefined}><button type="button" className="au-icon" aria-expanded={on} aria-label={`Details: ${name}`} onClick={() => setOpen(on ? open.filter((x) => x !== id) : [...open, id])}><ChevronRight className="chev" size={16} aria-hidden="true" /></button></td>{cells(r)}{action && <td className="au-open">{action(r)}</td>}</tr>
                  {on && <tr className="au-detail"><td /><td colSpan={columns.length + (action ? 1 : 0)}><div>{detail(r)}</div></td></tr>}
                </Fragment>
              )
            })}
            {!found.length && <tr><td colSpan={columns.length + (action ? 2 : 1)} className="au-none">{query ? `Nothing matches “${query}”.` : 'Nothing to show yet.'}</td></tr>}
          </tbody>
        </table>
      </div>
      <nav className="au-pager" aria-label={`Pages: ${caption}`}><small role="status">{found.length ? `${at * size + 1} to ${Math.min(found.length, (at + 1) * size)} of ${found.length}` : '0 rows'}</small><span className="au-grow" />
        {pages > 1 && <>
          <IconButton label="Previous page" icon={ArrowLeft} disabled={at === 0} onClick={() => setPage(at - 1)} />
          {near.map((i, k) => <Fragment key={i}>{k > 0 && i - near[k - 1] > 1 && <span aria-hidden="true">…</span>}<button type="button" className="au-page" aria-label={`Page ${i + 1}`} aria-current={i === at ? 'page' : undefined} onClick={() => setPage(i)}>{i + 1}</button></Fragment>)}
          <IconButton label="Next page" icon={ArrowRight} disabled={at === pages - 1} onClick={() => setPage(at + 1)} />
        </>}</nav>
    </div>
  )
}
