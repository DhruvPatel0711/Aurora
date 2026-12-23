import { useEffect, useLayoutEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type RefObject } from 'react'

/** For touch-and-drag surfaces around a popup (a board): they must leave its presses and wheel alone. */
export const NO_BOARD = 'nodrag nopan nowheel'

/** Shows `pop` in the browser's top layer beside `anchor`, on the side with room. It stays where it is in the
 *  page's tree, so it also works in full screen, inside a dialog and on a zoomed board. */
export function usePopup(open: boolean, anchor: RefObject<HTMLElement | null>, pop: RefObject<HTMLElement | null>, { side = 'bottom', match }: { side?: 'top' | 'bottom'; match?: boolean } = {}) {
  useLayoutEffect(() => {
    const el = pop.current
    if (!open || !el) return
    const place = () => {
      const a = anchor.current?.getBoundingClientRect()
      if (!a) return
      el.style.minWidth = match ? `${a.width}px` : ''
      el.style.maxHeight = ''
      const gap = 6, edge = 8
      const below = innerHeight - a.bottom - gap - edge
      const above = a.top - gap - edge
      const want = Math.min(el.scrollHeight + 2, 300)
      const up = side === 'top' ? above >= want || above > below : below < want && above > below
      el.style.maxHeight = `${Math.max(120, Math.min(300, up ? above : below))}px`
      el.style.top = up ? 'auto' : `${a.bottom + gap}px`
      el.style.bottom = up ? `${innerHeight - a.top + gap}px` : 'auto'
      const left = Math.max(edge, Math.min(a.left, innerWidth - el.offsetWidth - edge))
      el.style.left = `${left}px`
      el.style.transformOrigin = `${Math.max(0, a.left - left)}px ${up ? '100%' : '0'}`
      el.toggleAttribute('data-up', up)
    }
    el.showPopover?.()
    place()
    const moved = (e: Event) => { if (!el.contains(e.target as Node)) place() }
    addEventListener('scroll', moved, true)
    addEventListener('resize', place)
    return () => {
      removeEventListener('scroll', moved, true)
      removeEventListener('resize', place)
      if (el.isConnected) el.hidePopover?.()
    }
  }, [open, anchor, pop, side, match])
}

/** Closes a popup when focus, a press or the wheel lands outside of `ref`. */
export function useDismiss<E extends HTMLElement = HTMLDivElement>(open: boolean, close: () => void) {
  const ref = useRef<E>(null)
  useEffect(() => {
    if (!open) return
    const out = (e: Event) => { if (!ref.current?.contains(e.target as Node)) close() }
    addEventListener('pointerdown', out, true)
    addEventListener('wheel', out, { capture: true, passive: true })
    return () => {
      removeEventListener('pointerdown', out, true)
      removeEventListener('wheel', out, true)
    }
  })
  return { ref, onBlur: (e: FocusEvent) => { if (open && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) close() } }
}

/** A list with one highlight, which glides under the pointer and jumps for the keyboard. */
export function useList(open: boolean, count: number, pick: (i: number) => void) {
  const ref = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState({ i: 0, keys: true })
  const active = Math.min(at.i, count - 1)
  useLayoutEffect(() => {
    const box = ref.current
    if (!open || !box) return
    const row = box.querySelectorAll<HTMLElement>('[data-row]')[active]
    box.toggleAttribute('data-keys', at.keys)
    box.style.setProperty('--glide-y', `${row?.offsetTop ?? 0}px`)
    box.style.setProperty('--glide-h', `${row?.offsetHeight ?? 0}px`)
    if (row && at.keys) {
      if (row.offsetTop < box.scrollTop) box.scrollTop = row.offsetTop - 28
      else if (row.offsetTop + row.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = row.offsetTop + row.offsetHeight - box.clientHeight + 4
    }
  })
  return {
    ref,
    active,
    go: (i: number) => setAt({ i, keys: true }),
    hover: (i: number) => { if (i !== active) setAt({ i, keys: false }) },
    /** Arrow keys, Home, End and Enter. True when the key was used. */
    onKey: (e: KeyboardEvent) => {
      if (!count) return false
      const to = { ArrowDown: (active + 1) % count, ArrowUp: (active - 1 + count) % count, Home: 0, End: count - 1 }[e.key]
      if (to === undefined && e.key !== 'Enter') return false
      e.preventDefault()
      if (to === undefined) pick(active)
      else setAt({ i: to, keys: true })
      return true
    },
  }
}
