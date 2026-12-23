# Component showcase

62 interactive components in 31 kinds, two of each, in four palettes, light and dark. All names and numbers on the page are samples.

- **Look at it**: open `aurora-showcase.html`. It is one file and needs nothing else.
- **Pick from it**: each kind has a first pick (`4`) and a second (`4b`). Every card links to the 21st.dev component it follows. The code here is our own.
- **Reuse it**: copy `controls.tsx`, `overlays.tsx`, `chat.tsx`, `content.tsx`, `colour.ts` and `showcase.css`. In the CSS, leave out the part after `/* the page */`, but keep the reduced-motion block at the end. They need React, lucide-react and the variables in `src/design/tokens.css`.
- **Change it**: edit, then run `npm run showcase` to rebuild the single file. `main.tsx` holds the page and the sample data.

This page is the reference and is not part of the app build.

Some approved picks go against `DESIGN.md`. The owner decided on 2026-12-23 to keep them here only: do not build them into the app as they are.

- "Hover is a surface step, never movement" and "Motion explains, never decorates": the board cards lift (27), the empty state fans out (28), the cards tilt (25b) and the empty rows drift (28b). With reduced motion none of them moves.
- "Pills only for status dots": the pill buttons (8b), the suggestion and starter chips (6, 2b) and the undo pill (21).
