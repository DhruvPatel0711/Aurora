import { useEffect, useRef } from 'react'

/** When `at` moves on, the control that had focus is gone or disabled: this puts focus on the first control of the next one. */
export function useFocusNext(at: number) {
  const box = useRef<HTMLElement>(null)
  const last = useRef(at)
  useEffect(() => {
    if (last.current === at) return
    last.current = at
    box.current?.querySelector<HTMLElement>('input, textarea, button')?.focus({ preventScroll: true })
  }, [at])
  return (el: HTMLElement | null) => { box.current = el }
}
