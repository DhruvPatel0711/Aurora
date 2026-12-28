import { useEffect, useState } from 'react'

export type Theme = 'system' | 'light' | 'dark'
const KEY = 'tutor-theme'

/** Give the browser tab's icon the colours the logo has now. The file keeps the drawing; only its two colours change. */
async function paintTabIcon(): Promise<void> {
  const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
  if (!link) return // the showcase and shared pages have none
  const svg = await fetch('/favicon.svg').then((r) => (r.ok ? r.text() : '')).catch(() => '')
  if (!svg) return
  const css = getComputedStyle(document.documentElement)
  const own = svg.replaceAll('#fb8c4a', css.getPropertyValue('--accent').trim()).replaceAll('#111111', css.getPropertyValue('--on-accent').trim())
  link.href = `data:image/svg+xml,${encodeURIComponent(own)}`
}

/** The learner's colour choice; "system" follows the computer. Stored in the browser. */
export function useTheme(): [Theme, (t: Theme) => void] {
  const [theme, setTheme] = useState<Theme>(() => (localStorage.getItem(KEY) as Theme | null) ?? 'system')
  useEffect(() => {
    if (theme === 'system') document.documentElement.removeAttribute('data-theme')
    else document.documentElement.setAttribute('data-theme', theme)
    localStorage.setItem(KEY, theme)
    void paintTabIcon()
    if (theme !== 'system' || typeof matchMedia !== 'function') return
    const system = matchMedia('(prefers-color-scheme: dark)')
    const repaint = () => void paintTabIcon()
    system.addEventListener('change', repaint)
    return () => system.removeEventListener('change', repaint)
  }, [theme])
  return [theme, setTheme]
}

export type Palette = 'ember' | 'meadow' | 'dusk' | 'citrus'
export const PALETTES: { id: Palette; label: string; colours: string }[] = [
  { id: 'ember', label: 'Ember', colours: 'orange and ink blue' },
  { id: 'meadow', label: 'Meadow', colours: 'emerald and coral' },
  { id: 'dusk', label: 'Dusk', colours: 'indigo and amber' },
  { id: 'citrus', label: 'Citrus', colours: 'lime and violet' },
]
const PALETTE_KEY = 'tutor-palette'

/** The two colours on top of black and white (see design/tokens.css). Stored in the browser. */
export function usePalette(): [Palette, (p: Palette) => void] {
  const [palette, setPalette] = useState<Palette>(() => (localStorage.getItem(PALETTE_KEY) as Palette | null) ?? 'ember')
  useEffect(() => {
    document.documentElement.dataset.palette = palette
    localStorage.setItem(PALETTE_KEY, palette)
    void paintTabIcon()
  }, [palette])
  return [palette, setPalette]
}
