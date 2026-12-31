# Component showcase

62 interactive components in 31 kinds, two of each, the login and account forms (33, 33b), own API keys with their privacy page (34, 34b; copy `src/keys/`), and two scroll bars (32 for the page, 32b for boxes inside it), in four palettes, light and dark. All names and numbers on the page are samples.

- **Look at it**: open `aurora-showcase.html`. It is one file and needs nothing else.
- **Pick from it**: "Chosen" marks what the owner picked for the app on 2026-12-23 (`LEFT_OUT` in `main.tsx` lists the rest). Each kind has a first pick (`4`) and a second (`4b`). Every card links to the 21st.dev component it follows. The code here is our own.
- **Reuse it**: copy `src/ui/` (buttons, fields, lists, menu, dialogs, drawers, command bar, toast, selection bar, chat list, chips, steps, numbered questions, quiz answers, search-and-pick field, read-aloud line, play button, progress, number cards, table with rows that open, board card, flashcard, file drop, empty, error and loading states; styles in `components.css`), then `controls.tsx`, `overlays.tsx`, `chat.tsx`, `content.tsx`, `colour.ts` and `showcase.css` for the parts the app does not use yet. In `showcase.css`, leave out the part after `/* the page */`, but keep the reduced-motion block at the end. They need React, lucide-react, zustand and the variables in `src/design/tokens.css`.
- **Change it**: edit, then run `npm run showcase` to rebuild the single file. `main.tsx` holds the page and the sample data.

This page is the reference and is not part of the app build.

Some approved picks go against the general rules in `DESIGN.md`. The owner decided on 2026-12-23 to build the chosen ones (2b, 6, 21, 27, 28) into the app as they are shown here; `DESIGN.md` names them as exceptions. The ones that were not chosen (8b, 25b, 28b) stay on this page only.

- "Hover is a surface step, never movement" and "Motion explains, never decorates": the board cards lift (27), the empty state fans out (28), the cards tilt (25b) and the empty rows drift (28b). With reduced motion none of them moves.
- "Pills only for status dots": the pill buttons (8b), the suggestion and starter chips (6, 2b) and the undo pill (21).
