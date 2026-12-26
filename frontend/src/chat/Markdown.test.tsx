import { render } from '@testing-library/react'
import { Markdown } from './Markdown'

test('renders markdown, code and math', () => {
  const { container } = render(
    <Markdown text={'**bold**\n\n$x^2$\n\n```python\nprint(1)\n```'} />,
  )
  expect(container.querySelector('strong')?.textContent).toBe('bold')
  expect(container.querySelector('.katex')).not.toBeNull()
  expect(container.querySelector('code.language-python')).not.toBeNull()
})

test('a picture in an answer is named but never loaded: its address could carry text out', () => {
  const { container } = render(<Markdown text={'![your notes](https://evil.example/?q=private)\n\n![][p]\n\n[p]: https://evil.example/2'} />)
  expect(container.querySelector('img')).toBeNull()
  expect(container.innerHTML).not.toContain('evil.example')
  expect(container.textContent).toContain('[Picture: your notes]')
})

test('a link says which site it opens, unless its words already do', () => {
  const { container } = render(<Markdown text={'[Read more](https://evil.example/?q=private) or https://example.com/a'} />)
  expect(container.textContent).toBe('Read more (evil.example) or https://example.com/a')
})
