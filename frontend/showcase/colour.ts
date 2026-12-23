/** Colours as hue (0 to 360), saturation and lightness (0 to 1), and as #rrggbb. */
export type Hsl = { h: number; s: number; l: number }

export function toHex({ h, s, l }: Hsl): string {
  const part = (n: number) => {
    const k = (n + h / 30) % 12
    const v = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))
    return Math.round(v * 255).toString(16).padStart(2, '0')
  }
  return `#${part(0)}${part(8)}${part(4)}`
}

/** Reads "#abc", "abc" or "#aabbcc"; null when it is not a colour. */
export function fromHex(text: string): Hsl | null {
  const raw = text.trim().replace('#', '')
  if (!/^([0-9a-f]{3}|[0-9a-f]{6})$/i.test(raw)) return null
  const full = raw.length === 3 ? [...raw].map((c) => c + c).join('') : raw
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255)
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b)
  const l = max - d / 2
  const h = !d ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return { h: h * 60, s: d ? d / (1 - Math.abs(2 * l - 1)) : 0, l }
}
