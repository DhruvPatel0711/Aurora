import { expect, test } from 'vitest'
import { perSecond } from './Panels'

test('the small line keeps the last minute, the newest value of each second', () => {
  const history = Array.from({ length: 1001 }, (_, i): [number, number] => [i / 10, i]) // 100 s, ten a second
  const points = perSecond(history)
  expect(points[0][0]).toBeGreaterThanOrEqual(40)
  expect(points).toHaveLength(61)
  expect(points.at(-1)).toEqual([100, 1000])
  expect(perSecond([])).toEqual([])
})
