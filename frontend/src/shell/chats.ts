// The list of chats, shared by the navbar (on every page) and the chat page.
import { create } from 'zustand'
import { fetchConversations, markSeen, pinConversation, type ConversationSummary } from '../chat/socket'
import { toast } from '../ui/Toast'

export const useChats = create<{
  list: ConversationSummary[]
  answering: string | null // the chat the tutor is writing in right now
  refresh: () => void
  setAnswering: (id: string | null) => void
  /** This page no longer hears about the answer (it is done, or the server finishes it alone). */
  letGo: (id: string | null, answering: boolean) => void
  seen: (id: string) => void
  pin: (id: string, pinned: boolean) => void
}>((set) => {
  const change = (id: string | null, patch: Partial<ConversationSummary>) => set((s) => ({ list: s.list.map((c) => (c.id === id ? { ...c, ...patch } : c)) }))
  return {
    list: [],
    answering: null,
    refresh: () => void fetchConversations().then((list) => set({ list })).catch(() => {}),
    setAnswering: (answering) => set({ answering }),
    letGo: (id, answering) => { set({ answering: null }); change(id, { answering }) },
    seen: (id) => { change(id, { unread: false }); void markSeen(id).catch(() => {}) },
    pin: (id, pinned) => {
      change(id, { pinned })
      pinConversation(id, pinned).catch(() => { change(id, { pinned: !pinned }); toast('That could not be saved. Try again.') })
    },
  }
})

/** `#/c/<id>` opens a chat; `#/` is a new one. */
export const chatHref = (id: string | null) => (id ? `#/c/${id}` : '#/')
export const chatIdFrom = (hash: string) => /^#\/c\/([0-9a-f-]{36})/.exec(hash)?.[1] ?? null

const DAY = 86_400_000

/** Chats whose title has every word of the query: pinned ones, then by when they last changed (newest first). */
export function groupChats(list: ConversationSummary[], query: string, now = new Date()): { label: string; chats: ConversationSummary[] }[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const shown = list.filter((c) => words.every((w) => c.title.toLowerCase().includes(w)))
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const label = (c: ConversationSummary) => {
    const t = Date.parse(c.updated_at)
    if (Number.isNaN(t) || t >= midnight) return 'Today'
    if (t >= midnight - DAY) return 'Yesterday'
    if (t >= midnight - 7 * DAY) return 'Previous 7 days'
    return 'Earlier'
  }
  const groups: { label: string; chats: ConversationSummary[] }[] = []
  for (const c of [...shown.filter((c) => c.pinned), ...shown.filter((c) => !c.pinned)]) {
    const l = c.pinned ? 'Pinned' : label(c)
    const g = groups.find((x) => x.label === l)
    if (g) g.chats.push(c)
    else groups.push({ label: l, chats: [c] })
  }
  return groups
}
