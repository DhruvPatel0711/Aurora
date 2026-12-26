import 'highlight.js/styles/github.css'
import 'katex/dist/katex.min.css'
import { memo } from 'react'
import ReactMarkdown from 'react-markdown'
import rehypeHighlight from 'rehype-highlight'
import rehypeKatex from 'rehype-katex'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import { linkCitations } from './cite'
import { normalizeMath } from './math'
import type { Source } from './socket'

type Props = { text: string; sources?: Source[] | null; onCite?: (source: Source) => void }

/** Kept as it is while its text stays the same: drawing it is slow, and a chat redraws on every key and token. */
export const Markdown = memo(function Markdown({ text, sources, onCite }: Props) {
  const count = sources?.length ?? 0
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm, remarkMath]}
      rehypePlugins={[rehypeKatex, rehypeHighlight]}
      components={{
        // Never loaded: a picture's address can carry text out (?q=your+notes) without a click, and a
        // file or web page can talk the model into writing one.
        img({ alt }) {
          return <span className="muted">[Picture{alt ? `: ${alt}` : ''}]</span>
        },
        a({ href, children }) {
          const n = href?.startsWith('#cite-') ? Number(href.slice(6)) : null
          const source = n === null ? undefined : sources?.find((s) => s.n === n)
          if (source) {
            return (
              <button
                type="button"
                className="cite"
                onClick={() => onCite?.(source)}
                aria-label={`Source ${source.n}: ${source.title}`}
              >
                {children}
              </button>
            )
          }
          // The label is the model's words, so say where the link really goes before anyone clicks it.
          const site = href && URL.canParse(href) ? new URL(href).host : ''
          return (
            <>
              <a href={href} target="_blank" rel="noreferrer noopener">
                {children}
              </a>
              {site && !String(children).includes(site) && <span className="muted"> ({site})</span>}
            </>
          )
        },
      }}
    >
      {linkCitations(normalizeMath(text), count)}
    </ReactMarkdown>
  )
})
