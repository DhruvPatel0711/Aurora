import { Copy, Lightbulb, MessageCircleQuestion, Sparkles } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Button } from './Button'
import { cx } from './cx'
import { IconButton } from './IconButton'
import { NO_BOARD } from './popup'

const MAX_QUOTE = 2000
export type Selected = { text: string; rect: DOMRect; host: HTMLElement }

/** The selected text, where it sits on screen, and the element `find` says it belongs to (null: not one of ours). */
function readSelection(find: (el: HTMLElement) => HTMLElement | null): Selected | null {
  const sel = window.getSelection()
  if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null
  const text = sel.toString().trim()
  if (text.length < 2) return null
  const range = sel.getRangeAt(0)
  const node = range.commonAncestorContainer
  const el = (node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement) as HTMLElement | null
  const host = el && find(el)
  if (!host) return null
  const rect = range.getBoundingClientRect()
  if (!rect.width && !rect.height) return null
  return { text: text.slice(0, MAX_QUOTE), rect, host }
}

/** Follows the selection once the pointer or the key that made it is up. A press elsewhere, scrolling or the wheel
 *  puts it away, although the words stay selected: the page may move under it. */
export function useSelected(find: (el: HTMLElement) => HTMLElement | null): [Selected | null, () => void] {
  const [found, setFound] = useState<Selected | null>(null)
  useEffect(() => {
    const check = () => window.setTimeout(() => setFound(readSelection(find)), 0)
    const ours = (t: EventTarget | null) => t instanceof HTMLElement && !!find(t)
    let began = false
    const down = (e: PointerEvent) => {
      began = ours(e.target)
      if (!(e.target as Element).closest?.('.au-tools-popover')) setFound(null)
    }
    const up = (e: PointerEvent) => { if (began || ours(e.target)) check() }
    const key = (e: KeyboardEvent) => { if (e.shiftKey || e.key === 'Shift' || ((e.ctrlKey || e.metaKey) && e.key === 'a')) check() }
    const clear = () => { if (!window.getSelection()?.toString().trim()) setFound(null) }
    const away = () => setFound(null)
    const scrolled = (e: Event) => setFound((f) => (f && (e.target as Node).contains(f.host) ? null : f)) // something else scrolling leaves the words where they are
    document.addEventListener('pointerdown', down, true)
    document.addEventListener('pointerup', up)
    document.addEventListener('keyup', key)
    document.addEventListener('selectionchange', clear)
    window.addEventListener('scroll', scrolled, true)
    window.addEventListener('wheel', away, { capture: true, passive: true })
    return () => {
      document.removeEventListener('pointerdown', down, true)
      document.removeEventListener('pointerup', up)
      document.removeEventListener('keyup', key)
      document.removeEventListener('selectionchange', clear)
      window.removeEventListener('scroll', scrolled, true)
      window.removeEventListener('wheel', away, true)
    }
  }, [find])
  return [found, useCallback(() => setFound(null), [])]
}

/** The bar over the selected text; under it when there is no room above, or a finger's own menu is there. */
export function SelectionTools({ at, children }: { at: Selected; children: ReactNode }) {
  const bar = useRef<HTMLDivElement>(null)
  const below = at.rect.top < 64 || (typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches)
  useLayoutEffect(() => {
    const el = bar.current!
    const half = el.offsetWidth / 2
    el.style.left = `${Math.max(8, Math.min(innerWidth - el.offsetWidth - 8, at.rect.left + at.rect.width / 2 - half))}px`
  })
  return createPortal(
    // a press on the bar must not take the selection away
    <div ref={bar} className={cx('au-tools-popover', NO_BOARD, below && 'below')} role="toolbar" aria-label="Selected text" style={{ top: below ? at.rect.bottom : at.rect.top }} onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()}>{children}</div>,
    at.host.closest('main') ?? document.body, // out of the zoomed board, still in the page's main part
  )
}

const askable = (el: HTMLElement) => (el.closest('[contenteditable="true"]') ? null : el.closest<HTMLElement>('[data-askable]')) // an editor has its own bar

/**
 * Select text in an answer, a note or a card, and a small bar appears above it. Ask hands the quote (and the
 * element it came from) to the prompt; Explain and Simpler hand it on with the question already written.
 */
export function SelectionAsk({ onAsk }: { onAsk: (quote: string, host: HTMLElement, question?: string) => void }) {
  const [found, close] = useSelected(askable)
  if (!found) return null
  const done = () => { window.getSelection()?.removeAllRanges(); close() }
  const ask = (question?: string) => () => { onAsk(found.text, found.host, question); done() }
  return (
    <SelectionTools at={found}>
      <Button variant="ghost" size="sm" icon={MessageCircleQuestion} aria-label="Ask about this" onClick={ask()}>Ask</Button>
      <Button variant="ghost" size="sm" icon={Lightbulb} onClick={ask('Explain this.')}>Explain</Button>
      <Button variant="ghost" size="sm" icon={Sparkles} onClick={ask('Say this more simply.')}>Simpler</Button>
      <IconButton label="Copy" icon={Copy} onClick={() => { void navigator.clipboard?.writeText(found.text).catch(() => {}); done() }} />
    </SelectionTools>
  )
}

/** The quote as it goes into a message: markdown quote lines, then the learner's own words. */
export function withQuote(quote: string, text: string): string {
  const quoted = quote.split('\n').map((l) => `> ${l}`).join('\n')
  return text.trim() ? `${quoted}\n\n${text.trim()}` : quoted
}
