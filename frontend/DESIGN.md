# Design

The look of Aurora in one place. Tokens live in `src/design/tokens.css`; components use
`var(--name)` and never raw colours. If a colour you need is missing, add a token first.

## Themes
Light is the default look; dark follows the system, or the learner's choice in the sidebar (stored in the browser, `data-theme` on `<html>`). Both are defined in `src/design/tokens.css` with the same names, so components never know which is active. Contrast is checked in both themes by the axe sweep in `e2e/app.spec.ts`.

## Principles
1. **Calm and readable.** Monochrome greys, dark ink, one orange accent. The lesson is the star.
2. **Meaning never by colour alone.** Every status has a word or a symbol next to its colour (`✓ Healthy`, `⚠ Busy`, `✕ Overloaded`).
3. **Motion explains, never decorates.** Packets show where things go; `prefers-reduced-motion` turns them off and the meaning stays in text.
4. **Keyboard first.** Every control is reachable and shows a visible focus ring (`--focus-ring`).

## Colour
| Token | Use |
|---|---|
| `--bg`, `--panel`, `--surface`, `--scene-bg` | page, sidebar and cards, white inputs, drawing area |
| `--ink`, `--muted` | text, secondary text |
| `--line`, `--line-soft` | borders, grid lines |
| `--accent`, `--accent-tint`, `--accent-soft`, `--accent-mid` | the one accent and its tints (user bubble, selected, step dots) |
| `--success` `--information` `--warning` `--critical` `--neutral` (+ `-bg`) | status: strong colour for text and border, `-bg` for fills |
| `--stroke`, `--block-*`, `--machine-*`, `--track`, `--axis` | scene drawing |
| `--mark-bg`, `--mark-line` | the cited passage highlight |

Status pairs are used by metric cards, gauges and chips, always with the rating word.
Contrast (WCAG ratios, measured): `--ink` on `--bg` 16.1; `--muted` on `--bg` 5.4 and on `--panel` 4.9; every status colour on its `-bg` is at least 4.5 (success 4.5, information 4.6, warning 5.2, critical 5.5, neutral 4.8).

## Type
Instrument Sans (variable, self-hosted) for the interface; Newsreader only for the large page headlines (login, home, profile, gallery, lab), weight 400. Body 15 px on a 1.5 line, weights 400 and 500 only: hierarchy comes from size and colour, never from bold. Three text roles: `--ink`, `--ink-2`, `--muted` (muted is at least 4.5:1 on every surface, light and dark). Labels are sentence case, no uppercase tracking. Numbers use tabular figures.

## Shape and space
Radius: `--radius-sm` 6 (keycaps, tags), `--radius-md` 8 (inputs, buttons, rows), `--radius-lg` 12 (cards, scenes), `--radius-xl` 16 (the message box, the home preview). An inner radius is the outer one minus the padding between them (the 16 px message box holds 8 px buttons). Pills only for status dots, and for the exceptions below.
Space steps: 4, 8, 12, 16, 24 (`--space-1` to `--space-5`).

## Patterns
- **Every asynchronous view has four states:** loading (`ui/Skeleton.tsx`: grey lines or cards in the shape of what comes), empty (`ui/EmptyState.tsx`: three tiles, what to do next, a button), error (`ui/ErrorNote.tsx`: plain words, one Retry that loads the data again, never the page), result.
- **Lessons:** scene on top, narration beside or below, metric cards under. The current step is `aria-current="step"`. One bar holds play, the line, speed and captions; the line counts steps, not seconds, and its colour runs on while a step is read. The rest sits in the row under it.
- **Numbers:** `ui/MetricCard.tsx`. The line of the last minute shows only where the scene keeps a history. Digits do not roll while a simulation runs. Gauges go two to a card (`ui/DualMetric.tsx`).
- **Logo**: "Horizon", a circle with a wave across it, chosen by the owner on 2026-12-28 out of 60. It is drawn in `AuroraMark` (`shell/Nav.tsx`) and in `public/favicon.svg`: change both together. It has no colours of its own; `ui/theme.ts` gives the tab icon those of the palette and mode.
- **Login and signup** (`auth/Gate.tsx`): the form on the left; on the right, from 960 px, a graph from the app that works, so people see what Aurora does before they log in. No made-up quotes or numbers, and no sign-in buttons for services Aurora does not use. A small form alone in an empty page looked unfinished (owner, 2026-12-28).
- **Action words never break**: a short label such as "Open" keeps its width and the text beside it wraps. In a narrow card it was cut into "Ope" and "n" (owner, 2026-12-28).
- **Things to open** (boards, visuals) are cards with a picture (`ui/BoardCard.tsx`). **Things to look up** (the library) are a table (`ui/ExpandableTable.tsx`): search, ten to a page, a row opens for the details, and on phones only the columns that matter most.
- **Flashcards** turn over (`ui/Flashcard.tsx`); only the side you see can be reached by keyboard or read aloud.
- **Uploads** (`ui/FileDrop.tsx`): one row per file, and a file stays there until it is dismissed. Retry is offered only when sending the same file again could work. In the message box a file is a chip.
- **Nothing scrolls sideways on a phone** unless it is a drawing or a formula; code lines wrap.
- **Chat:** user bubble tinted with `--accent-tint`; assistant text on the page; tools' activity folded into one line.
- **Cards for tool results** (quiz question, grade) use `--surface` with a `--line` border and a status chip.
- **Shared controls and popups** live once, in `src/ui` with their CSS in `src/ui/components.css`; the app and the showcase both use them. Use these before writing a new one.
- **Dialogs, drawers and full-screen views** are the native `<dialog>` through `ui/Dialog.tsx`. A drawer dims the page, except on a board (outline, restore points), where the board stays in use beside it. On phones a drawer comes from the bottom and can be dragged shut.
- **Delete with Undo**: `deleteWithUndo` in `ui/Toast.tsx`. The delete is sent when the toast leaves; pointing at the toast or focusing it holds both.
- **The command bar asks first**: Enter sends the question; `/` or an arrow key reaches the commands.

## Quiet chrome, rich moments
The frame (sidebar, rows, buttons, borders) uses a true grey ramp (no tint), hairlines at 12% of the ink colour, and one orange accent (`#c2410c` light, `#fb8c4a` dark) for the primary action, selection, focus and the thing being learned. Nothing else in the chrome is coloured; status colours appear only with a word or symbol, and scene tones only inside drawings. Colour and detail go into the visual the tutor draws: on the home screen a working graph, in chat the scene, plot, bars or graph. Hover is a surface step, never movement; the only motion is a quick press and the typing dots.

## Exceptions the owner chose
Picked by the owner from the component showcase on 2026-12-23, to be built as shown there. The rules above stay for everything else.
- **Pill shapes**: suggestion chips under an answer, starter chips, and the undo toast.
- **Lift on hover**: board cards rise by 2 px. Nothing else moves under the pointer.
- **Fan**: the three tiles of an empty state spread out under the pointer.

With reduced motion none of them moves.

## Not allowed
Purple gradients, glass blur, glow effects, colour-only status, text under 12 px, motion that cannot be turned off.
