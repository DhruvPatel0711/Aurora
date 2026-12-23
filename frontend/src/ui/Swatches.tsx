import { Check } from 'lucide-react'
import { useId } from 'react'
import { vars } from './cx'

/** One colour (or pair of colours) out of a few. The name of the chosen one belongs in text beside it. */
export function Swatches({ label, options, value, onChange }: { label: string; options: { id: string; label: string; colours: string[] }[]; value: string; onChange: (id: string) => void }) {
  const name = useId()
  return (
    <div className="au-swatches" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <label key={o.id} title={o.label} data-swatch={o.id} style={vars({ '--c1': o.colours[0], '--c2': o.colours[1] ?? o.colours[0] })}>
          <input type="radio" name={name} value={o.id} checked={o.id === value} aria-label={o.label} onChange={() => onChange(o.id)} />
          <Check size={14} strokeWidth={3} aria-hidden="true" />
        </label>
      ))}
    </div>
  )
}
