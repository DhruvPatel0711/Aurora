import { reflectOn } from '../profile/api'
import { chatHref, useChats } from '../shell/chats'
import { toast } from '../ui/Toast'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Scene } from '../engine/schema/types.generated'
import {
  type DetourStep,
  createConversation,
  fetchMessages,
  openSocket,
  saveCards,
  type Card,
  type ChatMessage,
  type ConversationSummary,
  type ActivityStep,
  type ServerEvent,
  type Source,
} from './socket'

export function useChat() {
  const conversations: ConversationSummary[] = useChats((s) => s.list)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [streaming, setStreaming] = useState(false)
  const [connected, setConnected] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [detour, setDetour] = useState<{ steps: DetourStep[]; n: number } | null>(null)
  const [pointer, setPointer] = useState<{ ids: string[]; n: number } | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  const pendingSources = useRef<Source[] | null>(null)
  const pendingActivity = useRef<ActivityStep[]>([])
  const [steps, setSteps] = useState<ActivityStep[]>([]) // the same list, for the page while no answer is there yet
  const pendingLesson = useRef<Scene | null>(null)
  const pendingCards = useRef<Card[]>([])
  const ws = useRef<WebSocket | null>(null)
  // the answer being written; `left` once the learner opened another chat meanwhile
  const turn = useRef<{ id: string | null; left: boolean } | null>(null)
  const activeRef = useRef<string | null>(null)
  useEffect(() => {
    activeRef.current = activeId
  }, [activeId])

  // closing the tab also ends a session
  useEffect(() => {
    const bye = () => activeRef.current && reflectOn(activeRef.current, true)
    addEventListener('pagehide', bye)
    return () => removeEventListener('pagehide', bye)
  }, [])

  const refreshList = useChats((s) => s.refresh)

  /** Show a chat as the server has it now. */
  const load = useCallback(async (id: string) => {
    const saved = await fetchMessages(id)
    if (activeRef.current !== id) return null // another chat was opened meanwhile
    setMessages(saved)
    useChats.getState().seen(id)
    return saved
  }, [])

  /** The turn is over for this page: finished, failed, or cut off (then the server goes on alone). */
  const endTurn = useCallback((cutOff = false) => {
    const t = turn.current
    turn.current = null
    setStreaming(false)
    setStatus(null)
    pendingSources.current = null
    pendingLesson.current = null
    pendingCards.current = []
    pendingActivity.current = []
    setSteps([])
    if (t) useChats.getState().letGo(t.id, cutOff)
  }, [])

  const onEvent = useCallback(
    (e: ServerEvent) => {
      const t = turn.current
      if (t?.left) {
        // these words belong to a chat that is not on screen, or that was reopened halfway
        if (e.type === 'conversation') { t.id = e.id; useChats.getState().setAnswering(e.id); refreshList() }
        else if (e.type === 'status' || e.type === 'activity') setStatus(e.text)
        else if (e.type === 'message_done' || e.type === 'error') {
          endTurn()
          if (activeRef.current === t.id && t.id) void load(t.id).catch(() => {})
          refreshList()
          if (e.type === 'error') toast('The tutor could not answer in the chat you left. Ask again there.')
        }
        return
      }
      // read now: a whole answer can arrive before React runs the updates below, and its end clears these
      const activity = pendingActivity.current
      const lesson = pendingLesson.current
      const sources = pendingSources.current
      const earlier = pendingCards.current
      if (e.type === 'conversation') {
        if (t) t.id = e.id
        useChats.getState().setAnswering(e.id)
        activeRef.current = e.id // set now, so the address change below does not reopen the chat
        setActiveId(e.id)
        if (location.hash !== chatHref(e.id)) location.hash = chatHref(e.id)
        refreshList()
      } else if (e.type === 'status') {
        setStatus(e.text)
      } else if (e.type === 'activity') {
        pendingActivity.current = [...pendingActivity.current, { agent: e.agent, text: e.text }]
        setSteps(pendingActivity.current)
        setStatus(e.text)
      } else if (e.type === 'insert_steps') {
        setDetour((d) => ({ steps: e.steps, n: (d?.n ?? 0) + 1 }))
      } else if (e.type === 'highlight') {
        setPointer((p) => ({ ids: e.ids, n: (p?.n ?? 0) + 1 }))
      } else if (e.type === 'lesson') {
        pendingLesson.current = e.scene
        setPointer(null)
        // Show the lesson at once; the Tutor's words follow.
        setMessages((m) =>
          m.some((x) => x.id === 'streaming')
            ? m.map((x) => (x.id === 'streaming' ? { ...x, lesson: e.scene } : x))
            : [...m, { id: 'streaming', role: 'assistant', content: '', lesson: e.scene, activity }],
        )
      } else if (e.type === 'card') {
        pendingCards.current = [...pendingCards.current, e.card]
        const cards = pendingCards.current
        setMessages((m) =>
          m.some((x) => x.id === 'streaming')
            ? m.map((x) => (x.id === 'streaming' ? { ...x, cards } : x))
            : [...m, { id: 'streaming', role: 'assistant', content: '', cards, activity }],
        )
      } else if (e.type === 'sources') {
        pendingSources.current = e.items
      } else if (e.type === 'reset') {
        // The Tutor said something and then called a tool: that text is not the final answer.
        setMessages((m) => m.filter((x) => x.id !== 'streaming'))
      } else if (e.type === 'token') {
        setStatus(null)
        setMessages((m) => {
          const last = m[m.length - 1]
          if (last?.role === 'assistant' && last.id === 'streaming') {
            return [...m.slice(0, -1), { ...last, content: last.content + e.text }]
          }
          return [
            ...m,
            {
              id: 'streaming',
              role: 'assistant',
              content: e.text,
              sources,
              activity,
              lesson,
              cards: earlier.length ? earlier : null,
            },
          ]
        })
      } else if (e.type === 'message_done') {
        setMessages((m) =>
          m.map((x) =>
            x.id === 'streaming'
              ? { ...x, id: e.message_id, provider: e.provider, model: e.model, fallback_used: e.fallback_used }
              : x,
          ),
        )
        endTurn()
        if (activeRef.current) useChats.getState().seen(activeRef.current)
        refreshList()
      } else if (e.type === 'error') {
        setError(e.message)
        endTurn()
      }
    },
    [refreshList, endTurn, load],
  )

  useEffect(() => {
    let closed = false
    let retry: number | undefined
    const connect = () => {
      const sock = openSocket(onEvent, () => {
        if (closed) return
        setConnected(false)
        if (turn.current) { endTurn(true); setMessages((m) => m.filter((x) => x.id !== 'streaming')) }
        retry = window.setTimeout(connect, 1500)
      })
      sock.onopen = () => { setConnected(true); refreshList() }
      ws.current = sock
    }
    connect()
    refreshList()
    return () => {
      closed = true
      window.clearTimeout(retry)
      ws.current?.close()
      if (turn.current) endTurn(true)
    }
  }, [onEvent, refreshList, endTurn])

  // An answer this page does not hear (asked before a reload, from another page, or cut off): the
  // navbar keeps the list fresh, so wait for it there and then show what was saved.
  const elsewhere = !streaming && !!activeId && conversations.some((c) => c.id === activeId && c.answering)
  const waited = useRef<string | null>(null)
  useEffect(() => {
    if (elsewhere) { waited.current = activeId; return }
    const id = waited.current
    waited.current = null
    if (!id || id !== activeRef.current || turn.current) return
    void load(id).then((saved) => {
      if (saved?.at(-1)?.role === 'user') setError('The tutor could not answer that. Try again.')
    }).catch(() => {})
  }, [elsewhere, activeId, load])

  const send = useCallback((content: string, images: { mime: string; data: string }[] = [], documents: string[] = []) => {
    if (!ws.current || ws.current.readyState !== WebSocket.OPEN) {
      setError('Not connected to the backend.')
      return
    }
    setError(null)
    setStreaming(true)
    turn.current = { id: activeRef.current, left: false }
    useChats.getState().setAnswering(activeRef.current)
    setMessages((m) => [...m, { id: crypto.randomUUID(), role: 'user', content, images: images.length ? images : null }])
    ws.current.send(
      JSON.stringify({ type: 'user_message', content, conversation_id: activeRef.current, images, documents }),
    )
  }, [])

  /** End the answer early. The server keeps what was written and finishes the turn as usual. */
  const stop = useCallback(() => {
    if (ws.current?.readyState === WebSocket.OPEN) ws.current.send(JSON.stringify({ type: 'stop' }))
  }, [])

  const open = useCallback(async (id: string | null) => {
    // leaving a conversation: let the memory keeper read it (it skips anything already read)
    if (activeRef.current === id && id !== null) return // already open (a new chat just got its id)
    if (activeRef.current && activeRef.current !== id) reflectOn(activeRef.current)
    if (turn.current) turn.current.left = true
    activeRef.current = id
    setActiveId(id)
    setError(null)
    if (id) await load(id)
    else setMessages([])
  }, [load])

  /** The conversation to attach materials to; the first upload in a new chat creates it. */
  const ensureConversation = useCallback(async () => {
    if (activeRef.current) return activeRef.current
    const id = await createConversation()
    activeRef.current = id
    setActiveId(id)
    history.replaceState(null, '', chatHref(id))
    dispatchEvent(new HashChangeEvent('hashchange'))
    refreshList()
    return id
  }, [refreshList])

  /** The learner acted on a card: keep the new state on the message and on the server. */
  const updateCard = useCallback((messageId: string, card: Card) => {
    setMessages((m) =>
      m.map((x) => {
        if (x.id !== messageId || !x.cards) return x
        const cards = x.cards.map((c) => (c.id === card.id ? card : c))
        if (messageId !== 'streaming') void saveCards(messageId, cards)
        return { ...x, cards }
      }),
    )
  }, [])

  const answering = useChats((s) => s.answering)
  const mine = streaming && answering === activeId // asked from this page, so it can be stopped here
  const here = elsewhere || mine // the answer belongs to the chat on screen
  return { ensureConversation, updateCard, conversations, activeId, messages, streaming: streaming || elsewhere, here, connected, error, status: here ? status : null, steps: here ? steps : [], pointer, detour, send, stop: mine ? stop : undefined, open }
}
