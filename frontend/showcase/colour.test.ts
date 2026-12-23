import { expect, test } from 'vitest'
import { fromHex, toHex } from './colour'

test('a hex colour survives the trip to hue, saturation and lightness', () => {
  for (const hex of ['#000000', '#ffffff', '#c2410c', '#1d4ed8', '#047857', '#808080', '#ff00ff']) expect(toHex(fromHex(hex)!)).toBe(hex)
})
test('short and bare forms are read, anything else is refused', () => {
  expect(toHex(fromHex(' abc ')!)).toBe('#aabbcc')
  for (const bad of ['', '#12', '#12345', 'blue', '#gggggg']) expect(fromHex(bad)).toBeNull()
})
