// The lesson player: a stage you can turn and zoom, a timeline of scenes, video-style controls,
// and an explanation beside it. Everything here is generic: it reads the scene's steps, their
// kinds, callouts and numbers, never a particular lesson.
import { Switch } from '../ui/Switch'
import { Select } from '../ui/Select'
import {
  AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, Captions, Flag, Lightbulb, ListChecks, Maximize, Minimize,
  RotateCcw, Volume2, VolumeX, Workflow, Wrench, type LucideIcon,
} from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { rate, formatValue, CATEGORY_SYMBOL } from '../engine/format/format'
import type { LessonPlayer, PlayerState, StepKind } from '../engine/lesson/lesson'
import type { Scene } from '../engine/schema/types.generated'
import type { VariableStore } from '../engine/variables/store'
import { useVariable } from './hooks'
import { SPEEDS, type usePlayback } from './playback'
import { setVoicePref, useVoicePref } from './voice'
import { Button } from '../ui/Button'
import { PlayButton } from '../ui/PlayButton'
import { Slider } from '../ui/Slider'
import { Tabs } from '../ui/Tabs'
import { IconButton } from '../ui/IconButton'

type Playback = ReturnType<typeof usePlayback>
type Step = NonNullable<Scene['timeline']>['steps'][number]

const KIND: Record<StepKind, { label: string; icon: LucideIcon }> = {
  setup: { label: 'Setup', icon: Flag },
  concept: { label: 'Concept', icon: Lightbulb },
  flow: { label: 'Flow', icon: Workflow },
  problem: { label: 'Problem', icon: AlertTriangle },
  fix: { label: 'Fix', icon: Wrench },
  result: { label: 'Result', icon: CheckCircle2 },
  recap: { label: 'Recap', icon: ListChecks },
}
const kindOf = (s?: Step) => KIND[s?.kind ?? 'concept']
const short = (s: string, n = 14) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)

/** Full screen for one element: a page-filling overlay that always works, plus the browser's own full screen when it allows it. */
export function useFullscreen(ref: React.RefObject<HTMLElement | null>) {
  const [on, setOn] = useState(false)
  useEffect(() => {
    // The browser left its full screen (Esc): leave the overlay too.
    const change = () => { if (!document.fullscreenElement) setOn(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOn(false) }
    document.addEventListener('fullscreenchange', change)
    addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('fullscreenchange', change)
      removeEventListener('keydown', esc)
    }
  }, [ref])
  const toggle = () => {
    if (on) {
      setOn(false)
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
    } else {
      setOn(true)
      void ref.current?.requestFullscreen?.()?.catch(() => {})
    }
  }
  return { on, available: true, toggle }
}

/** Which voice reads the narration. Shown only when the natural voice is installed on this computer. */
function VoicePick() {
  const { pref, status } = useVoicePref()
  if (!status?.available) return null
  const value = pref.engine === 'browser' ? 'browser' : pref.voice
  return (
    <Select inline hideLabel label="Voice" title="Narration voice" value={value} onChange={(v) => setVoicePref(v === 'browser' ? { engine: 'browser' } : { engine: 'natural', voice: v })}
      options={[...status.voices.map((v) => ({ id: v.id, label: v.label })), { id: 'browser', label: 'Browser voice' }]} />
  )
}

// ---- over the stage -----------------------------------------------------------------------------

function HudCard({ card, store }: { card: NonNullable<NonNullable<Scene['overlays']>['metricCards']>[number]; store: VariableStore }) {
  const value = useVariable(store, card.variableRef)
  const r = rate(value, card.thresholds)
  return (
    <div className={`hud-card${r ? ` cat-${r.category}` : ''}`}>
      <span className="hud-label">{card.label}</span>
      <span className="hud-value" aria-label={`${card.label}: ${formatValue(value, card.format, card.precision, card.currency)}`}>
        {formatValue(value, card.format, card.precision, card.currency)}
      </span>
      {r && <span className="hud-rating"><span aria-hidden="true">{CATEGORY_SYMBOL[r.category]}</span> {r.label}</span>}
    </div>
  )
}

/** Numbers drawn on the stage itself, top right, for the cards a scene marks as "hud". */
export function Hud({ scene, store, on }: { scene: Scene; store: VariableStore; on: (id: string) => boolean }) {
  const cards = (scene.overlays?.metricCards ?? []).filter((c) => c.placement === 'hud' && on(c.id))
  if (cards.length === 0) return null
  return <div className="hud">{cards.map((c) => <HudCard key={c.id} card={c} store={store} />)}</div>
}

export function Legend({ scene }: { scene: Scene }) {
  const items = scene.stage?.legend
  if (!items?.length) return null
  return (
    <ul className="legend-stage" aria-label="Legend">
      {items.map((i) => (
        <li key={`${i.tone}${i.label}`}><span className={`swatch tone-${i.tone}`} aria-hidden="true" />{i.label}</li>
      ))}
    </ul>
  )
}

export function CaptionBar({ text, at }: { text: string; at: number }) {
  return (
    <p className="captions" aria-hidden="true">
      {at >= 0 ? <Spoken text={text} at={at} /> : text}
    </p>
  )
}

/** The narration with the word being spoken marked. */
export function Spoken({ text, at }: { text: string; at: number }) {
  const rest = text.slice(at)
  const end = rest.search(/\s/)
  const word = end === -1 ? rest : rest.slice(0, end)
  return (
    <>
      {text.slice(0, at)}
      <mark className="spoken">{word}</mark>
      {rest.slice(word.length)}
    </>
  )
}

// ---- timeline and controls -----------------------------------------------------------------------

export function Timeline({ scene, lesson, state, playback }: { scene: Scene; lesson: LessonPlayer; state: PlayerState; playback: Playback }) {
  const steps = scene.timeline?.steps ?? []
  const current = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    current.current?.scrollIntoView?.({ block: 'nearest', inline: 'center' })
  }, [state.index])
  return (
    <div className="timeline" role="group" aria-label="Go to a step">
      <ol>
        {steps.map((s, i) => {
          const Icon = kindOf(s).icon
          return (
            <li key={s.id}>
              <button
                ref={i === state.index ? current : undefined}
                type="button"
                className={i === state.index ? `node current${playback.heard ? ' done' : ''}` : i < state.index ? 'node done' : 'node'}
                aria-label={`Go to step ${i + 1}`}
                aria-current={i === state.index ? 'step' : undefined}
                title={s.title ?? `Step ${i + 1}`}
                onClick={() => lesson.goTo(i)}
              >
                <Icon size={14} strokeWidth={1.75} aria-hidden="true" />
              </button>
              <span className="node-label" aria-hidden="true">{i + 1} {short(s.title ?? '')}</span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

/** The lesson as a line of steps. The handle is on the step; the colour runs on while the step is read. */
function StepLine({ scene, lesson, state, playback }: { scene: Scene; lesson: LessonPlayer; state: PlayerState; playback: Playback }) {
  const { index, total } = state
  const go = (i: number) => { const to = Math.min(total - 1, Math.max(0, i)); if (to !== index) lesson.goTo(to) }
  const title = scene.timeline?.steps[index]?.title
  return (
    <Slider aria-label="Position in the lesson" min={0} max={total} step={1} value={index} fill={index + playback.progress}
      aria-valuetext={`${index + 1} of ${total}${title ? `, ${title}` : ''}`} onChange={(e) => go(Number(e.target.value))} />
  )
}

export function ControlBar({
  scene, lesson, state, playback, fullscreen,
}: {
  scene: Scene
  lesson: LessonPlayer
  state: PlayerState
  playback: Playback
  fullscreen: ReturnType<typeof useFullscreen>
}) {
  const { playing, guided, muted, captions, speed, voice } = playback
  return (
    <div className="controls-bar" role="toolbar" aria-label="Lesson controls">
      <div className="au-player">
        <PlayButton playing={playing} title={playing ? 'Pause (Space)' : 'Play (Space)'} onClick={playback.toggle} />
        <span className="au-now" aria-hidden="true">{state.index + 1}/{state.total}</span>
        <StepLine {...{ scene, lesson, state, playback }} />
        <Select inline hideLabel label="Speed" title="Narration and animation speed" value={String(speed)} onChange={(v) => playback.setSpeed(Number(v))} options={SPEEDS.map((s) => ({ id: String(s), label: `${s}×` }))} />
        <IconButton icon={Captions} size={18} label="Captions" title="Captions (C)" aria-pressed={captions} onClick={() => playback.setCaptions(!captions)} />
      </div>
      <div className="controls-row">
        <Button size="sm" aria-label="Previous scene" title="Previous scene" onClick={() => lesson.back()} disabled={state.atStart}>
          <ChevronLeft size={16} aria-hidden="true" /> <span className="ctl-text">Previous</span>
        </Button>
        <Switch accent label="Guided mode" title="Narrate each scene and move on by itself" checked={guided} onChange={playback.setGuided} />
        <span className="spacer" />
        {voice.supported && (
          <IconButton icon={muted ? VolumeX : Volume2} label={muted ? 'Narration voice off' : 'Narration voice on'} title="Narration voice (M)" aria-pressed={!muted} onClick={() => playback.setMuted(!muted)} />
        )}
        <VoicePick />
        <IconButton icon={RotateCcw} label="Start the lesson again" title="Start again" onClick={playback.restart} />
        {fullscreen.available && (
          <IconButton icon={fullscreen.on ? Minimize : Maximize} label={fullscreen.on ? 'Leave full screen' : 'Full screen'} title="Full screen (F)" aria-pressed={fullscreen.on} onClick={fullscreen.toggle} />
        )}
        <Button size="sm" aria-label="Next" title="Next scene" onClick={() => lesson.next()} disabled={state.atEnd}>
          <span className="ctl-text">Next</span> <ChevronRight size={16} aria-hidden="true" />
        </Button>
      </div>
    </div>
  )
}

// ---- the explanation beside the stage -------------------------------------------------------------

export function ExplainPanel({
  scene, lesson, state, playback, children,
}: {
  scene: Scene
  lesson: LessonPlayer
  state: PlayerState
  playback: Playback
  children?: ReactNode
}) {
  const [tab, setTab] = useState<'explain' | 'scenes'>('explain')
  const steps = scene.timeline?.steps ?? []
  const step = steps[state.index]
  const kind = kindOf(step)
  const KindIcon = kind.icon
  const objectives = scene.metadata.objectives ?? []
  return (
    <section className="explain" aria-label="Lesson">
      <Tabs label="Lesson views" value={tab} onChange={setTab} options={[{ id: 'explain', label: 'Explain' }, { id: 'scenes', label: `Steps · ${state.total}` }]}>
      {tab === 'explain' ? (
        <div className="explain-body">
          <p className="step-count">
            <span className="kind"><KindIcon size={12} aria-hidden="true" /> {kind.label}</span>
            Step {state.index + 1} of {state.total}
            {state.title ? ` · ${state.title}` : ''}
          </p>
          <p className="narration-text" aria-live="polite">
            {playback.voice.at >= 0 ? <Spoken text={state.narration} at={playback.voice.at} /> : state.narration}
          </p>
          {state.callout && (
            <aside className={`callout ${state.callout.tone}`}>
              <b>{state.callout.tone === 'idea' ? 'Key idea' : state.callout.tone === 'tip' ? 'Tip' : 'Watch out'}</b>
              <span>{state.callout.text}</span>
            </aside>
          )}
          {state.changes.length > 0 && (
            <div className="changes">
              <h2>What changed in this step</h2>
              <ul>{state.changes.map((c) => <li key={c}>{c}</li>)}</ul>
            </div>
          )}
          {objectives.length > 0 && state.index === 0 && (
            <div className="changes">
              <h2>In this lesson you will</h2>
              <ul>{objectives.map((o) => <li key={o}>{o}</li>)}</ul>
            </div>
          )}
          <div className="actions" role="group" aria-label="Lesson steps">
            <Button size="sm" onClick={() => lesson.replay()}>Replay step</Button>
          </div>
          <p className="hint keys-hint"><kbd>Space</kbd> play or pause · <kbd>←</kbd> <kbd>→</kbd> scenes · <kbd>F</kbd> full screen · <kbd>M</kbd> voice · <kbd>C</kbd> captions</p>
        </div>
      ) : (
        <ol className="scene-list">
          {steps.map((s, i) => {
            const Icon = kindOf(s).icon
            return (
              <li key={s.id}>
                <button type="button" className={i === state.index ? 'current' : ''} aria-current={i === state.index ? 'step' : undefined} onClick={() => { lesson.goTo(i); setTab('explain') }}>
                  <Icon size={14} aria-hidden="true" /> <span>{s.title ?? `Step ${i + 1}`}</span>
                  <small>{kindOf(s).label}</small>
                </button>
              </li>
            )
          })}
        </ol>
      )}
      </Tabs>
      {children}
    </section>
  )
}
