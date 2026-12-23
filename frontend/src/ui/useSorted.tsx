import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { cx } from './cx'

export type Row = Record<string, string | number>
/** `wide`: left out on narrow screens. */
export type Column<R> = { key: keyof R & string; label: string; format?: (v: R[keyof R], row: R) => ReactNode; wide?: boolean }
export type Sort = { key: string; down: boolean }

/** Headings that sort, and the cells under them. Without a `start` the rows keep the order they came in. */
export function useSorted<R extends Row>(columns: Column<R>[], rows: R[], start?: Sort, onSort?: () => void) {
  const [sort, setSort] = useState<Sort | undefined>(start)
  const sorted = sort ? [...rows].sort((a, b) => {
    const x = a[sort.key], y = b[sort.key]
    return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))) * (sort.down ? -1 : 1)
  }) : rows
  const side = (c: Column<R>) => cx(typeof rows[0]?.[c.key] === 'number' && 'num', c.wide && 'wide') || undefined
  const heads = columns.map((c) => {
    const on = sort?.key === c.key
    const Icon = !on ? ArrowUpDown : sort.down ? ArrowDown : ArrowUp
    const first = typeof rows[0]?.[c.key] === 'number' // numbers start from the largest, words from A
    return <th key={c.key} scope="col" className={side(c)} aria-sort={on ? (sort.down ? 'descending' : 'ascending') : 'none'}><button type="button" onClick={() => { setSort({ key: c.key, down: on ? !sort.down : first }); onSort?.() }}>{c.label}<Icon size={13} aria-hidden="true" /></button></th>
  })
  const cells = (r: R) => columns.map((c) => <td key={c.key} className={side(c)}>{c.format ? c.format(r[c.key], r) : r[c.key]}</td>)
  return { sorted, heads, cells }
}
