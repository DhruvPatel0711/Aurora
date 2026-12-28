import { act, renderHook, waitFor } from '@testing-library/react'
import { usePalette } from './theme'

test('the tab icon takes the colours of the chosen palette', async () => {
  document.head.innerHTML = '<link rel="icon" href="/favicon.svg"><style>[data-palette="dusk"] { --accent: #4338ca; --on-accent: #ffffff; }</style>'
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, text: async () => '<svg><rect fill="#fb8c4a"/><path fill="#111111"/></svg>' })))
  const { result } = renderHook(() => usePalette())
  act(() => result.current[1]('dusk'))
  const icon = () => decodeURIComponent(document.querySelector<HTMLLinkElement>('link[rel="icon"]')!.href)
  await waitFor(() => expect(icon()).toContain('<rect fill="#4338ca"/><path fill="#ffffff"/>'))
  vi.unstubAllGlobals()
  localStorage.clear()
  document.head.innerHTML = ''
})
