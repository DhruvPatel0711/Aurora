import { PickField } from '../ui/PickField'
import { Segmented } from '../ui/Segmented'
import '@xyflow/react/dist/style.css'
import { Background, BackgroundVariant, MiniMap, Panel, ReactFlow, useReactFlow, ReactFlowProvider, type Connection, type EdgeChangeset, type Node, type NodeChangeset } from '@xyflow/react'
import { Clapperboard, MessageSquare, Download, Frame, Upload, History, ListTree, Maximize, Sparkles, LayoutGrid, Redo2, StickyNote, Undo2, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { listSavedScenes } from './library'
import { shrink } from '../chat/images'
import { isPicture, useImports } from '../chat/imports'
import { fetchDocuments, type DocumentInfo } from '../chat/socket'
import type { Scene } from '../engine/schema/types.generated'
import { LAB_SCENES } from '../lab/scenes'
import { SceneBody } from '../lab/SceneBody'
import { getBoard, saveBoard } from './api'
import { BlockView, type BlockNode } from './blocks'
import { addBlocks, freeSpot, removeBlocks, useBoard } from './store'
import { newId, SIZE, type Block, type BlockType, type BoardDoc } from './types'
import { EDGE_LABELS, frameAround, nextInDirection, readingOrder, findBlocks, blockTitle } from './navigate'
import { useAutosave } from './useAutosave'
import { useBoardChat } from './useBoardChat'
import { CommandBar } from './CommandBar'
import { SelectionAsk, withQuote } from '../ui/SelectionAsk'
import { toast } from '../ui/Toast'
import { Button } from '../ui/Button'
import { IconButton } from '../ui/IconButton'
import { Drawer, Focus, Modal } from '../ui/Dialog'

const nodeTypes = { block: BlockView }

function toNodes(doc: BoardDoc, prev: Node[], onFocus: (id: string) => void): BlockNode[] {
  const old = new Map(prev.map((n) => [n.id, n]))
  return doc.blocks.map((b) => ({
    id: b.id,
    type: 'block' as const,
    position: { x: b.x, y: b.y },
    width: b.w,
    height: b.h,
    dragHandle: '.block-drag',
    zIndex: b.type === 'frame' ? -1 : 0,
    selected: old.get(b.id)?.selected ?? false,
    data: { block: b, onFocus },
  }))
}

const editingText = (t: EventTarget | null) => {
  const el = t as HTMLElement | null
  return !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))
}

function Board({ id }: { id: string }) {
  const { doc, info, error, quiet, undo, redo, load, past, future } = useBoard()
  const flow = useReactFlow()
  const flowRef = useRef(flow)
  useEffect(() => { flowRef.current = flow }, [flow])
  const [nodes, setNodes] = useState<Node[]>([])
  const nodesRef = useRef<Node[]>([])
  const [focus, setFocus] = useState<string | null>(null)
  const [picker, setPicker] = useState<'scene' | 'material' | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const [asking, setAsking] = useState<'press' | 'keys' | null>(null) // opened by the keyboard it comes without motion
  const [side, setSide] = useState<'history' | 'outline' | null>(null)
  const [edgeEdit, setEdgeEdit] = useState<string | null>(null)
  const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches
  const [quote, setQuote] = useState<{ text: string; block: string | null; question?: string } | null>(null)
  useAutosave()
  const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
  const glideTo = useCallback((blockId: string) => {
    window.setTimeout(() => {
      const b = useBoard.getState().doc.blocks.find((x) => x.id === blockId)
      if (b) void flow.setCenter(b.x + b.w / 2, b.y + b.h / 2, { zoom: Math.max(flow.getZoom(), 0.7), duration: reduce ? 0 : 400 })
    }, 40)
  }, [flow, reduce])
  const chat = useBoardChat(glideTo)
  const placeRef = useRef<(type: BlockType, data: Record<string, unknown>) => void>(() => {})
  const conversation = useBoard((st) => st.info?.conversation_id ?? null)
  const imports = useImports(
    useCallback(async () => { if (!conversation) throw new Error('The board is still opening.'); return conversation }, [conversation]),
    useCallback((d: DocumentInfo) => placeRef.current('material', { document_id: d.id, title: d.title }), []),
  )

  useEffect(() => {
    getBoard(id).then((info) => {
      load(info)
      // a board never looked at (made by hand elsewhere, or from a chat) opens showing everything
      const v = info.doc.view
      if (info.doc.blocks.length && v.x === 0 && v.y === 0 && v.zoom === 1) window.setTimeout(() => void flowRef.current.fitView({ padding: '8%' }), 60)
    }).catch((e) => useBoard.getState().setError(String(e.message ?? e)))
  }, [id, load]) // only when the board changes: reloading would throw away unsaved edits

  useEffect(() => {
    const next = toNodes(doc, nodesRef.current, setFocus)
    nodesRef.current = next
    setNodes(next)
  }, [doc])

  const onNodesChange = useCallback((changes: NodeChangeset<Node>) => {
    const next = changes.applyTo(nodesRef.current)
    nodesRef.current = next
    setNodes(next)
    const list = changes.toArray()
    const removed = new Set(list.filter((c) => c.type === 'remove').map((c) => c.id))
    const moved = list.some((c) => c.type === 'position' && c.dragging === false)
    const resized = list.some((c) => c.type === 'dimensions' && c.resizing === false)
    if (!removed.size && !moved && !resized) return
    const { doc: current } = useBoard.getState()
    const byId = new Map(next.map((n) => [n.id, n]))
    let out: BoardDoc = {
      ...current,
      blocks: current.blocks.map((b) => {
        const n = byId.get(b.id)
        if (!n) return b
        return { ...b, x: Math.round(n.position.x), y: Math.round(n.position.y), w: Math.round(n.width ?? n.measured?.width ?? b.w), h: Math.round(n.height ?? n.measured?.height ?? b.h) }
      }),
    }
    if (removed.size) out = removeBlocks(out, removed)
    useBoard.getState().commit(out)
    if (removed.size) toast(`${removed.size === 1 ? 'Block' : `${removed.size} blocks`} deleted`, () => useBoard.getState().undo())
  }, [])

  /** Select one block and bring it to the middle of the screen. */
  const jumpTo = useCallback((blockId: string) => {
    const next = nodesRef.current.map((n) => ({ ...n, selected: n.id === blockId }))
    nodesRef.current = next
    setNodes(next)
    glideTo(blockId)
  }, [glideTo])

  // keys: undo, redo and duplicate; text editors keep their own
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (editingText(e.target) || document.querySelector('.au-dialog[open]:not(.beside)')) return // a dialog has the screen
      if ((e.key === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !e.ctrlKey && !e.metaKey)) { e.preventDefault(); setAsking('keys'); return }
      if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.startsWith('Arrow')) {
        const current = nodesRef.current.find((n) => n.selected)?.id ?? null
        const dir = e.key.slice(5).toLowerCase() as 'up' | 'down' | 'left' | 'right'
        const next = nextInDirection(useBoard.getState().doc, current, dir, flow.screenToFlowPosition({ x: innerWidth / 2, y: innerHeight / 2 }))
        if (next) { e.preventDefault(); jumpTo(next) }
        return
      }
      if (e.key === 'Enter' && !e.ctrlKey) {
        const id = nodesRef.current.find((n) => n.selected)?.id
        const b = id && useBoard.getState().doc.blocks.find((x) => x.id === id)
        if (b && b.type === 'scene') { e.preventDefault(); setFocus(b.id) }
        else if (b) {
          const editor = document.querySelector<HTMLElement>(`[data-block="${b.id}"] .ProseMirror, [data-block="${b.id}"] button, [data-block="${b.id}"] input`)
          if (editor) { e.preventDefault(); editor.focus() }
        }
        return
      }
      if (e.shiftKey && e.code === 'Digit1') { e.preventDefault(); void flow.fitView({ padding: '8%', duration: 300 }); return }
      if (!(e.ctrlKey || e.metaKey)) return
      const k = e.key.toLowerCase()
      if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo() }
      else if ((k === 'z' && e.shiftKey) || k === 'y') { e.preventDefault(); redo() }
      else if (k === 'd') {
        e.preventDefault()
        const chosen = nodesRef.current.filter((n) => n.selected).map((n) => n.id)
        const s = useBoard.getState()
        const copies = s.doc.blocks.filter((b) => chosen.includes(b.id)).map((b) => ({ ...b, id: newId(), x: b.x + 40, y: b.y + 40, by: 'user' as const }))
        if (copies.length) s.commit(addBlocks(s.doc, copies))
      }
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [undo, redo, flow, jumpTo])

  // "Ask about this block" from a block's menu: select it and open the command bar
  useEffect(() => {
    const onAsk = (e: Event) => { jumpTo((e as CustomEvent<string>).detail); setAsking('press') }
    addEventListener('board:ask-about', onAsk)
    return () => removeEventListener('board:ask-about', onAsk)
  }, [jumpTo])

  // Retry on a turn that failed: the failed block makes way for a fresh one in the same place
  useEffect(() => {
    const onRetry = (e: Event) => {
      const { id, question } = (e as CustomEvent<{ id: string; question: string }>).detail
      const s = useBoard.getState()
      const old = s.doc.blocks.find((b) => b.id === id)
      if (!old || s.turn) return
      s.commit(removeBlocks(s.doc, new Set([id])))
      void chat.ask(question, [], { x: old.x, y: old.y })
    }
    addEventListener('board:retry', onRetry)
    return () => removeEventListener('board:retry', onRetry)
  }, [chat])

  const askTutor = async (q: string, block?: string | null) => {
    const chosen = nodesRef.current.filter((n) => n.selected).map((n) => n.id)
    if (block && !chosen.includes(block)) chosen.push(block) // the quoted block is what it is about
    return chat.ask(q, chosen, flow.screenToFlowPosition({ x: innerWidth / 2, y: innerHeight / 2 }))
  }
  /** Words selected on the board: with a question they are asked at once, otherwise the bar opens with the quote. */
  const askAbout = async (text: string, block: string | null, question?: string) => {
    if (question && !chat.busy && (await askTutor(withQuote(text, question), block))) return
    setQuote({ text, block, question })
    setAsking('press')
  }
  useEffect(() => {
    const onQuote = (e: Event) => { setQuote((e as CustomEvent<{ text: string; block: string }>).detail); setAsking('press') }
    addEventListener('board:ask-quote', onQuote)
    return () => removeEventListener('board:ask-quote', onQuote)
  }, [])

  const addFrame = () => {
    const s = useBoard.getState()
    const chosen = nodesRef.current.filter((n) => n.selected).map((n) => n.id)
    const frame = frameAround(s.doc, chosen, 'New frame')
    if (frame) { s.commit({ ...s.doc, blocks: [frame, ...s.doc.blocks] }); return }
    place('frame', { title: 'New frame' }, { w: 640, h: 420 })
  }

  const onConnect = useCallback((c: Connection) => {
    if (!c.source || !c.target || c.source === c.target) return
    const s = useBoard.getState()
    if (s.doc.edges.some((e) => e.source === c.source && e.target === c.target)) return
    const id = newId('e')
    s.commit({ ...s.doc, edges: [...s.doc.edges, { id, source: c.source, target: c.target, label: 'related', by: 'user' }] })
    setEdgeEdit(id) // pick what the link means right away
  }, [])

  const onEdgesChange = useCallback((changes: EdgeChangeset) => {
    const removed = new Set(changes.toArray().filter((c) => c.type === 'remove').map((c) => c.id))
    if (!removed.size) return
    const s = useBoard.getState()
    s.commit({ ...s.doc, edges: s.doc.edges.filter((e) => !removed.has(e.id)) })
  }, [])

  /** Put a new block in a free spot near the middle of the screen and select it. */
  const place = (type: BlockType, data: Record<string, unknown>, size = SIZE[type]) => {
    const s = useBoard.getState()
    const centre = flow.screenToFlowPosition({ x: innerWidth / 2, y: innerHeight / 2 })
    const at = freeSpot(s.doc, { x: centre.x - size.w / 2, y: centre.y - size.h / 2 }, size)
    const block: Block = { id: newId(), type, x: at.x, y: at.y, w: size.w, h: size.h, by: 'user', data }
    nodesRef.current = nodesRef.current.map((n) => ({ ...n, selected: false }))
    s.commit(addBlocks(s.doc, [block]))
    window.setTimeout(() => flow.setCenter(block.x + block.w / 2, block.y + block.h / 2, { zoom: Math.max(flow.getZoom(), 0.7), duration: 300 }), 30)
  }
  useEffect(() => { placeRef.current = place })

  // pictures land as picture blocks; every other file is read into this board's chat and lands as a material
  const importFiles = (files: File[]) => {
    for (const f of files.filter(isPicture)) void shrink(f).then((p) => place('image', { src: p.url, title: f.name }))
    const rest = files.filter((f) => !isPicture(f))
    if (rest.length) void imports.add(rest)
  }

  if (!info) return <main className="board-page"><p className="muted board-loading">{error ?? 'Opening the board…'}</p></main>
  const focused = focus ? doc.blocks.find((b) => b.id === focus) : null

  return (
    <main className="board-page" aria-label={`Board: ${info.title}`}
      onDragOver={(e) => e.dataTransfer.types.includes('Files') && e.preventDefault()}
      onDrop={(e) => { if (e.dataTransfer.files.length) { e.preventDefault(); importFiles([...e.dataTransfer.files]) } }}>
      <h1 className="sr-only">{info.title}</h1>
      <ReactFlow
        nodes={nodes}
        edges={doc.edges.map((e) => ({ id: e.id, source: e.source, target: e.target, label: e.label, className: 'board-edge', labelBgPadding: [6, 3] as [number, number], labelBgBorderRadius: 6 }))}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onEdgeDoubleClick={(_, edge) => setEdgeEdit(edge.id)}
        defaultViewport={doc.view}
        onMoveEnd={(_, v) => quiet({ ...useBoard.getState().doc, view: { x: Math.round(v.x), y: Math.round(v.y), zoom: Number(v.zoom.toFixed(3)) } })}
        minZoom={0.1}
        maxZoom={2}
        deleteKeyCode={focus ? null : ['Delete', 'Backspace']} // not from behind the full-screen view
        panOnDrag
        panOnScroll
        zoomOnScroll={false}
        zoomOnPinch
        selectionKeyCode="Shift"
        zoomActivationKeyCode={['Control', 'Meta']}
        proOptions={{ hideAttribution: false }}
      >
        <Background variant={BackgroundVariant.Dots} gap={22} size={1.2} />
        {!coarse && <MiniMap className="board-minimap" pannable zoomable ariaLabel="Board map: drag to move around" nodeBorderRadius={4} />}
        <Panel position="top-left" className="board-bar">
          <input className="board-title" aria-label="Board title" value={info.title} maxLength={200}
            onChange={(e) => useBoard.setState((s) => ({ info: s.info && { ...s.info, title: e.target.value }, dirty: true }))} />
          <Segmented label="View" value="board" onChange={() => { location.hash = `#/c/${info.conversation_id}` }}
            options={[{ id: 'chat', label: 'Chat', icon: MessageSquare }, { id: 'board', label: 'Board', icon: LayoutGrid }]} />
          <span className="board-status muted" role="status">{error ?? (useBoard.getState().dirty ? 'Saving…' : 'Saved')}</span>
          <IconButton icon={Undo2} label="Undo" title="Undo (Ctrl+Z)" disabled={!past.length || chat.busy} onClick={undo} />
          <IconButton icon={History} label="History" aria-pressed={side === 'history'} title="Restore points" onClick={() => setSide((v) => (v === 'history' ? null : 'history'))} />
          <IconButton icon={Download} label="Export as a web page" title="The whole board as one file that opens offline" onClick={() => void exportBoard(info.id, info.title).catch((e) => useBoard.getState().setError(String(e.message ?? e)))} />
          <IconButton icon={ListTree} label="Outline" aria-pressed={side === 'outline'} title="Outline: every block in reading order" onClick={() => setSide((v) => (v === 'outline' ? null : 'outline'))} />
          <IconButton icon={Maximize} label="Show everything" title="Show everything (Shift+1)" onClick={() => void flow.fitView({ padding: '8%', duration: 300 })} />
          <IconButton icon={Redo2} label="Redo" title="Redo (Ctrl+Shift+Z)" disabled={!future.length} onClick={redo} />
        </Panel>
        <Panel position="bottom-center" className="board-add" aria-label="Add to the board">
          <Button size="sm" className="ask" onClick={() => setAsking('press')} title="Ask the tutor (/ or Ctrl+K)"><Sparkles size={14} aria-hidden="true" /> Ask</Button>
          <Button size="sm" onClick={() => place('note', { text: '' })}><StickyNote size={14} aria-hidden="true" /> Note</Button>
          <Button size="sm" onClick={() => fileInput.current?.click()} title="Pictures, documents, slides, spreadsheets, audio, video (or drop them on the board)"><Upload size={14} aria-hidden="true" /> Import</Button>
          <Button size="sm" onClick={() => setPicker('scene')}><Clapperboard size={14} aria-hidden="true" /> Visual</Button>
          <Button size="sm" onClick={addFrame} title="Frame around the selected blocks"><Frame size={14} aria-hidden="true" /> Frame</Button>
          <input ref={fileInput} type="file" hidden multiple aria-label="Import files"
            onChange={(e) => {
              const files = [...(e.target.files ?? [])]
              e.target.value = ''
              importFiles(files)
            }} />
        </Panel>
        {imports.items.length > 0 && (
          <Panel position="bottom-left" className="board-imports">
            <ul className="imports" aria-label="Files">
              {imports.items.map((i) => (
                <li key={i.key} className={`import ${i.state}`}>
                  <span className="import-name">{i.name}</span>
                  <span className="import-state" role={i.state === 'failed' ? 'alert' : 'status'}>{i.state === 'uploading' ? 'Uploading…' : i.state === 'reading' ? 'Reading…' : i.state === 'ready' ? 'Added' : `Could not read it. ${i.detail ?? ''}`}</span>
                  {(i.state === 'ready' || i.state === 'failed') && <IconButton icon={X} size={12} label={`Dismiss ${i.name}`} onClick={() => imports.dismiss(i.key)} />}
                </li>
              ))}
            </ul>
          </Panel>
        )}
      </ReactFlow>

      <CommandBar
        open={!!asking}
        instant={asking === 'keys'}
        busy={chat.busy}
        selected={nodes.filter((n) => n.selected).length}
        onClose={() => { setAsking(null); setQuote(null) }}
        quote={quote?.text ?? null}
          question={quote?.question}
        onCommand={(cmd, arg) => {
          if (cmd === 'note') place('note', { text: arg })
          else if (cmd === 'frame') addFrame()
          else if (cmd === 'visual' || cmd === 'scene') setPicker('scene')
          else if (cmd === 'material') setPicker('material')
          else if (cmd === 'picture') fileInput.current?.click()
          setAsking(null)
        }}
        findBlocks={(text) => findBlocks(useBoard.getState().doc, text)}
        onJump={(id) => { setAsking(null); jumpTo(id) }}
        onDropQuote={() => setQuote(null)}
        onAsk={async (q) => {
            const ok = await askTutor(q, quote?.block)
            if (ok) { setAsking(null); setQuote(null) }
            return ok
          }}
      />
      <HistoryPanel boardId={info.id} open={side === 'history'} onClose={() => setSide(null)} />
      <Drawer open={side === 'outline'} modal={false} title="Outline" closeLabel="Close outline" onClose={() => setSide(null)}>
        <nav className="board-outline" aria-label="Outline">
          <ol className="pick-list">
            {readingOrder(doc).map(({ block, depth }) => (
              <li key={block.id} style={{ paddingLeft: depth * 14 }}>
                <button type="button" onClick={() => jumpTo(block.id)}>
                  <span className="outline-kind">{block.type === 'note' && block.data.role === 'answer' ? 'Answer' : block.type}</span> {blockTitle(block)}
                </button>
              </li>
            ))}
            {doc.blocks.length === 0 && <li className="muted">The board is empty.</li>}
          </ol>
        </nav>
      </Drawer>
      <EdgeEditor id={edgeEdit} onClose={() => setEdgeEdit(null)} />
      <SelectionAsk onAsk={(text, host, question) => askAbout(text, host.dataset.block ?? null, question)} />
      {chat.busy && <p className="board-turn-status" role="status">{chat.status ?? 'The tutor is answering…'}</p>}
      <ScenePicker open={picker === 'scene'} onClose={() => setPicker(null)} onPick={(scene) => { setPicker(null); place('scene', { scene }) }} />
      <MaterialPicker open={picker === 'material'} onClose={() => setPicker(null)} onPick={(d) => { setPicker(null); place('material', { document_id: d.id, title: d.title }) }} />
      {focused && focused.type === 'scene' && (
        <Focus open label="Scene, full screen" title={blockTitle(focused)} closeLabel="Close full screen" onClose={() => setFocus(null)}>
          <SceneBody scene={focused.data.scene as Scene} resumeKey={`board:${focused.id}`} />
        </Focus>
      )}
    </main>
  )
}

async function exportBoard(id: string, title: string) {
  const { info, doc, saved } = useBoard.getState()
  if (info) { const r = await saveBoard(info.id, info.version, doc, info.title); saved(r.version, doc, r.title) } // export what is on screen
  const r = await fetch(`/api/boards/${id}/export`, { method: 'POST' })
  if (!r.ok) throw new Error((await r.json().catch(() => null))?.detail ?? 'export failed')
  const url = URL.createObjectURL(await r.blob())
  Object.assign(document.createElement('a'), { href: url, download: `${title.replace(/[^\w -]/g, '').trim().replace(/\s+/g, '-') || 'board'}.html` }).click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

type Point = { id: string; reason: string; created_at: string; blocks: number }
const REASON: Record<string, string> = { tutor: 'Before the tutor changed blocks', timer: 'Automatic', manual: 'Saved by you', migration: 'Made from the chat' }

/** Restore points: save one now, or go back to one (that step can itself be undone). */
function HistoryPanel({ boardId, open, onClose }: { boardId: string; open: boolean; onClose: () => void }) {
  const [going, setGoing] = useState<Point | null>(null)
  const [asked, setAsked] = useState(false)
  return (
    <>
      <Drawer open={open} modal={false} title="Restore points" onClose={onClose}><HistoryList boardId={boardId} onRestore={(p) => { setGoing(p); setAsked(true) }} /></Drawer>
      <Modal open={asked} onClose={() => setAsked(false)} title="Go back to this point?" actions={<>
        <Button variant="ghost" onClick={() => setAsked(false)}>Keep it as it is</Button>
        <Button variant="primary" data-autofocus onClick={() => { setAsked(false); if (going) void restore(boardId, going).then(onClose).catch(() => toast('That point could not be opened. Try again.')) }}>Go back</Button>
      </>}>
        <p>The board will be as it was at {going && when(going)}. You can undo this.</p>
      </Modal>
    </>
  )
}

const when = (p: Point) => new Date(p.created_at.endsWith('Z') ? p.created_at : `${p.created_at}Z`).toLocaleString()
async function restore(boardId: string, p: Point) {
  const r = await fetch(`/api/boards/${boardId}/snapshots/${p.id}`)
  if (!r.ok) throw new Error('not found')
  const snap = await r.json()
  const s = useBoard.getState()
  s.commit({ ...snap.doc, view: s.doc.view })
}

function HistoryList({ boardId, onRestore }: { boardId: string; onRestore: (p: Point) => void }) {
  const [points, setPoints] = useState<Point[] | null>(null)
  const load = useCallback(() => { fetch(`/api/boards/${boardId}/snapshots`).then((r) => r.json()).then(setPoints).catch(() => setPoints([])) }, [boardId])
  useEffect(load, [load])
  const savePoint = () => {
    const { doc } = useBoard.getState()
    void fetch(`/api/boards/${boardId}/snapshots`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason: 'manual', doc }) }).then(load)
  }
  return (
    <div className="board-history">
      <Button variant="primary" onClick={savePoint}>Save a restore point now</Button>
      <ul>
        {points?.map((p) => (
          <li key={p.id}>
            <span>{REASON[p.reason] ?? p.reason}<br /><span className="muted">{when(p)} · {p.blocks} blocks</span></span>
            <Button size="sm" onClick={() => onRestore(p)}>Restore</Button>
          </li>
        ))}
        {points?.length === 0 && <li className="muted">No restore points yet. One is made before the tutor changes your blocks and every ten minutes of work.</li>}
      </ul>
    </div>
  )
}

function ScenePicker({ open, onPick, onClose }: { open: boolean; onPick: (s: Scene) => void; onClose: () => void }) {
  return <Modal open={open} onClose={onClose} title="Add a visual"><SceneList onPick={onPick} /></Modal>
}
function SceneList({ onPick }: { onPick: (s: Scene) => void }) {
  const [saved, setSaved] = useState<{ id: string; title: string }[]>([])
  useEffect(() => { listSavedScenes().then(setSaved).catch(() => {}) }, [])
  const [query, setQuery] = useState('')
  const items = useMemo(() => [
    ...saved.map((s) => ({ id: s.id, name: s.title, group: 'Your visuals' })),
    ...Object.values(LAB_SCENES).map((s) => ({ id: s.href, name: s.label, group: 'Built-in visuals' })),
  ], [saved])
  const pick = (id: string) => {
    const lab = Object.values(LAB_SCENES).find((s) => s.href === id)
    if (lab) onPick(lab.scene as unknown as Scene)
    else void fetch(`/api/scenes/${id}`).then((r) => r.json()).then((d) => onPick(d.scene))
  }
  return <PickField inline hideLabel label="Visuals" noun="visual" placeholder="Type a part of the name" items={items} text={query} onText={setQuery} onPick={(i) => pick(i.id)} />
}

function MaterialPicker({ open, onPick, onClose }: { open: boolean; onPick: (d: DocumentInfo) => void; onClose: () => void }) {
  return <Modal open={open} onClose={onClose} title="Add a material from the library"><MaterialList onPick={onPick} /></Modal>
}
function MaterialList({ onPick }: { onPick: (d: DocumentInfo) => void }) {
  const [docs, setDocs] = useState<DocumentInfo[] | null>(null)
  useEffect(() => { fetchDocuments().then(setDocs).catch(() => setDocs([])) }, [])
  const [query, setQuery] = useState('')
  if (!docs) return <p className="muted" role="status">Loading your files…</p>
  if (!docs.length) return <p className="muted">The library is empty. Upload files from the Materials library page.</p>
  return <PickField inline hideLabel label="Files" noun="file" placeholder="Type a part of the name" items={docs.map((d) => ({ id: d.id, name: d.title, kind: d.kind }))} text={query} onText={setQuery} onPick={(i) => onPick(docs.find((d) => d.id === i.id)!)} />
}

function EdgeEditor({ id, onClose }: { id: string | null; onClose: () => void }) {
  const edge = useBoard((s) => s.doc.edges.find((e) => e.id === id))
  const change = (edges: (all: BoardDoc['edges']) => BoardDoc['edges']) => { const s = useBoard.getState(); s.commit({ ...s.doc, edges: edges(s.doc.edges) }); onClose() }
  return (
    <Modal open={!!edge} onClose={onClose} title="What this connector means" actions={<Button variant="danger-outline" onClick={() => change((all) => all.filter((e) => e.id !== id))}>Remove connector</Button>}>
      <ul className="pick-list">
        {EDGE_LABELS.map((l) => (
          <li key={l}><button type="button" aria-pressed={edge?.label === l} onClick={() => change((all) => all.map((e) => (e.id === id ? { ...e, label: l } : e)))}>{l}</button></li>
        ))}
      </ul>
    </Modal>
  )
}

export function BoardPage({ id }: { id: string }) {
  return (
    <ReactFlowProvider>
      <Board key={id} id={id} />
    </ReactFlowProvider>
  )
}
