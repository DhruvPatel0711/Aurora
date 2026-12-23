export function Progress({ label, value, max }: { label: string; value: number; max: number }) {
  return <div className="au-progress" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value}><span style={{ transform: `scaleX(${max ? value / max : 0})` }} /></div>
}
