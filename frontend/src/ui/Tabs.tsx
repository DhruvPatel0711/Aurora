import { useId, type ReactNode } from 'react'
import { cx } from './cx'
import { roving, thumb, type Choice } from './Segmented'

/** Tabs across, or down the side with `vertical` (across again on a phone). */
export function Tabs<T extends string>({ label, options, value, onChange, vertical, className, children }: { label: string; options: Choice<T>[]; value: T; onChange: (id: T) => void; vertical?: boolean; className?: string; children: ReactNode }) {
  const id = useId()
  return (
    <div className={cx('au-tabs', vertical && 'vertical', className)}>
      <div className="au-tabs-bar">
        <div className="au-seg" role="tablist" aria-label={label} aria-orientation={vertical ? 'vertical' : undefined} onKeyDown={roving(options, value, onChange)} style={thumb(options, value)}>
          <span className="au-thumb" aria-hidden="true" />
          {options.map((o, i) => (
            <button key={o.id} type="button" role="tab" id={`${id}-${i}`} data-id={o.id} aria-selected={o.id === value} aria-controls={`${id}-panel`} tabIndex={o.id === value ? 0 : -1} disabled={o.disabled} onClick={() => onChange(o.id)}><span>{o.label}</span></button>
          ))}
        </div>
      </div>
      <div key={value} className="au-tabpanel" role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${options.findIndex((o) => o.id === value)}`} tabIndex={0}>{children}</div>
    </div>
  )
}
