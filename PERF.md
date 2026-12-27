# Performance

Measured on 26 December 2026 at commit `76a1e5a`: Intel i7-12650H, 16 GB, Windows 11, on mains power. One unrelated process used about 0.8 of a core throughout.

Run the benchmarks from `backend/` with `uv run python ../scripts/bench/bench.py COMMAND`. They use made-up rows in a temporary Postgres server and call no model. Each number is the median of five runs after one warm-up; the spread is the lowest and highest run. Run one at a time.

Two sizes: **now** matches the real database (65 chats, 10 boards, 6 visuals). **later** is a guess at a year of daily use (500 chats, 60 boards, 150 visuals, one chat of 40 messages). The page benchmarks use **later**; the short chat has 8 messages.

## Baseline

| Operation | Command | Baseline median | Spread | Current | Change |
|---|---|---|---|---|---|
| Start the backend (no voice model, no backup) | `start` | 7.4 s | 7.3 to 7.6 | | |
| Log in | `login` | 1,190 ms | 1,181 to 1,204 | | |
| Save a board, no visual changed (now) | `api` | 13.5 ms | 12.7 to 14.0 | | |
| Save a board, 1 visual changed (now) | `api` | 207.7 ms | 199.6 to 214.5 | | |
| Save a board, 4 visuals changed (now) | `api` | 790.8 ms | 778.6 to 799.8 | | |
| GET /api/conversations p50 / p95 (now) | `api` | 6.6 / 7.3 ms | 6.5 to 6.8 / 7.1 to 8.1 | | |
| GET /api/boards p50 / p95 (now) | `api` | 6.9 / 7.8 ms | 6.5 to 7.1 / 7.3 to 8.7 | | |
| GET /api/scenes p50 / p95 (now) | `api` | 5.7 / 6.8 ms | 5.6 to 6.2 / 6.5 to 7.1 | | |
| GET /api/conversations p50 / p95 (later) | `api` | 16.4 / 94.7 ms | 15.9 to 16.8 / 18.5 to 101.6 | | |
| GET /api/boards p50 / p95 (later) | `api` | 17.6 / 100.9 ms | 17.2 to 17.7 / 94.7 to 102.0 | | |
| GET /api/scenes p50 / p95 (later) | `api` | 16.1 / 103.1 ms | 15.8 to 16.8 / 100.7 to 110.8 | | |
| Home page LCP, empty cache / second visit | `page` | 376 / 168 ms | 340 to 424 / 164 to 268 | | |
| 40-message chat LCP, empty cache / second visit | `page` | 628 / 408 ms | 616 to 756 / 392 to 448 | | |
| Script loaded by the page | `page` | 1,635 KB | same every run | | |
| Slowest key to paint, 8 messages | `page` | 48 ms | 40 to 64 | | |
| Slowest key to paint, 40 messages | `page` | 104 ms | 96 to 136 | | |
| Page work per arriving token, 8 messages | `page` | 84.9 ms | 77.0 to 92.7 | | |
| Page work per arriving token, 40 messages | `page` | 127.3 ms | 124.6 to 138.5 | | |
| Slowest key to paint, 40 messages, `npm run dev` | `page --dev` | 368 ms | 352 to 440 | | |
| 40-message chat LCP, empty cache, `npm run dev` | `page --dev` | 1,312 ms | 1,288 to 1,352 | | |

The other endpoints measured (`/api/auth/me`, messages, library, review, profile) take 5 to 7 ms at both sizes and 1 to 3 queries.

The longest wait of all is the model: in the call log, `tutor_agent` on Groq takes 0.9 s (median) and 42 s (p95), and `lesson_scene` 4.6 s and 60 s. That time is spent at the provider or waiting for the free quota, so nothing below changes it.

## Checks before any change

Passed: ruff check, ruff format, 217 backend tests, `tsc`, oxlint (warnings only), 338 frontend tests (6 skipped), frontend build, MCP type check and 8 tests. Failed already: `ty check app` (`llm.py`, `memory.py`, `profile.py`, `rag/parse.py`). Not run: the Playwright browser suite.

## Bottlenecks, sorted by expected saving and how often it is felt

"Expected" numbers are estimates from the profile, not results.

| # | Bottleneck | Evidence | Share of total time | Proposed fix | Risk |
|---|---|---|---|---|---|
| 1 | Password hashing is slow in uv's Python build | `auth.py:42`, `auth.py:47`. `hashlib.scrypt` 1,186 ms; the installed `cryptography` package 217 ms with the same settings and identical output (7 of 7). Also 49 s of the 107 s that three test files take | About all of a login | Call `cryptography`'s scrypt, same strength. Expected: login about 0.25 s | Low. Stored passwords keep working. **Makes `cryptography` a direct dependency** (today it comes with others) |
| 2 | Each changed visual starts a Node process that compiles the JSON Schema again | `scenes.py:80`, `validate.ts:55`. `ajv.compile` is 131 of 203 ms in the CPU profile; starting Node alone is 67 ms | About 92% of saving a board with 1 visual | Compile the schema when the checker is built (Ajv's standalone output). Expected: 1 visual about 90 ms, 4 visuals about 300 ms | Medium: a build step changes, and browser, backend, share page and MCP server all use this checker. Existing tests cover the rules |
| 3 | The page compiles the same schema on every load | `validate.ts:54` runs at start-up: 99 of 310 ms of script on the home page | About a third of the script time | Comes with fix 2 | Same as 2 |
| 4 | Every key and every token draws all old answers again | `Markdown.tsx:15`. `Markdown` is 880 of 1,067 ms while typing 10 keys and 2,088 of 2,685 ms over 20 tokens | 82% of typing, 78% of a token | Wrap `Markdown` in React's `memo`. Expected: 40 messages about as fast as an empty chat | Low: its inputs already keep their identity between draws |
| 5 | SymPy loads at start, though only maths needs it | `mathsolve.py:6`: 1.8 of 7.4 s of imports | About 25% of a start | Import it on first use. Expected: start about 5.6 s | Low. The first maths question takes the 1.8 s instead |
| 6 | Python's garbage collector stops the server | Full collections of 77 to 201 ms walk about 238,000 objects, nearly all of them loaded modules. After `gc.freeze()`: 1 to 3 ms | Nearly all of the p95 above 20 ms, **later** size only | `gc.freeze()` once at start-up (`main.py`) | Low |
| 7 | The board and visual lists read whole documents to return a few fields | `boards.py:51`, `scene_library.py:72`. JSON decoding is 1.2 of 2.7 s in the profile; Postgres sends 2.5 MB of boards that the query without `doc` does not | About 45% of the lists, **later** size only; about 1 ms now | Let Postgres pick the fields | Low to medium: SQL on JSON, needs a test that the answer is the same |
| 8 | A board save checks its changed visuals one after another, each in its own Node process (found after fixes 1 to 7) | `boards.py:109`. Four checks in a row take 492 ms, one takes 119 ms, and starting Node alone 86 ms | About 95% of saving a board with 4 changed visuals | Send all changed visuals to one checker process | Low to medium: the checker gets a `--many` option, so it must be rebuilt together with the backend |

Looked at and not proposed:

- The ownership filter (`users.py`, `only_mine`) is 0.079 of 2.7 s. It keeps people's data apart; leave it alone.
- Splitting the 1.6 MB script by page: on this computer the download is quick, and the profile points at the schema and Markdown first. Measure again after 2 and 4.

## Results, one fix at a time

Each pair was measured in one sitting on 26 December 2026. The computer was slower than during the baseline and other programs came and went, so compare the numbers within a pair only. The numbers are the median and, in brackets, the lowest and highest of five runs.

| Fix | Operation | Before | After | Kept |
|---|---|---|---|---|
| 1 | Log in | 1,710 ms (1,547 to 1,889) | 367 ms (344 to 511) | Yes |
| 2 | Save a board, 1 visual changed (now) | 223 ms (208 to 242) | 104 ms (97 to 111) | Yes |
| 2 | Save a board, 4 visuals changed (now) | 821 ms (792 to 864) | 407 ms (387 to 417) | Yes |
| 3 | Home page LCP, second visit | 180 ms (160 to 224) | 116 ms (104 to 124) | Yes |
| 3 | Home page LCP, empty cache | 352 ms (276 to 364) | 280 ms (272 to 304) | Within the spread |
| 4 | Slowest key to paint, 40 messages | 120 ms (112 to 128) | 32 ms (24 to 32) | Yes |
| 4 | Slowest key to paint, 8 messages | 56 ms (48 to 64) | 24 ms (24 to 32) | Yes |
| 4 | Page work per arriving token, 40 messages | 137 ms (133 to 139) | 85 ms (80 to 93) | Yes |
| 4 | Page work per arriving token, 8 messages | 89 ms (85 to 90) | 76 ms (71 to 82) | Yes |
| 5 | Start the backend, first pair | 20.8 s (20.1 to 21.9) | 16.5 s (15.9 to 17.8) | Yes |
| 5 | Start the backend, second pair | 22.5 s (20.8 to 26.6) | 18.1 s (14.9 to 18.5) | Yes |
| 5 | Start the backend, third pair | 26.3 s (24.6 to 27.2) | 19.6 s (17.9 to 21.3) | Yes |
| 6 | GET /api/scenes p95 (later) | 102 ms (94 to 116) | 22 ms (22 to 34) | Yes |
| 6 | GET /api/boards p95 (later) | 95 ms (88 to 108) | 26 ms (23 to 31) | Yes |
| 6 | GET /api/conversations p95 (later) | 82 ms (30 to 86) | 37 ms (28 to 42) | Within the spread |
| 7 | GET /api/scenes p50 (later), first pair | 92 ms (78 to 101) | 37 ms (35 to 52) | Yes |
| 7 | GET /api/scenes p50 (later), second pair | 78 ms (77 to 100) | 36 ms (20 to 42) | Yes |
| 7 | GET /api/boards p50 (later), first pair | 102 ms (102 to 118) | 88 ms (46 to 89) | **No, reverted** |
| 7 | GET /api/boards p50 (later), second pair | 94 ms (82 to 112) | 118 ms (47 to 173) | **No, reverted** |
| 8 | Save a board, 4 visuals changed (now), first pair | 753 ms (717 to 855) | 217 ms (205 to 244) | Yes |
| 8 | Save a board, 4 visuals changed (now), second pair | 745 ms (726 to 799) | 231 ms (205 to 274) | Yes |
| 8 | Save a board, 1 visual changed (now), first pair | 206 ms (199 to 247) | 207 ms (202 to 215) | No change, as expected |

Notes:

- **Fixes 2 and 3** were measured against the original commit. The page's script grew from 1,635 to 1,687 KB. Of three pairs, only this one had steady numbers for operations the fix does not touch. The other two ran while something else slowed the computer, so they are not used.
- **Fix 5** was measured three times in turns, on a very busy computer. An earlier pair said 17.5 s to 5.2 s; that is not used, because the computer sped up between the two. The first maths question after a start now waits for SymPy, about 2 s.
- **Fix 6** shows only with a year of data; at today's size nothing changes. It covers what is loaded at start-up. With SymPy and the voice library loaded later, a full collection takes about 21 ms again (108 ms without the fix, about 0 ms right after start).
- **Fix 7, visual list:** on a quieter computer the gain was small, 18.3 ms (17.7 to 20.4) to 15.4 ms (10.6 to 16.2). It shows only with a year of data.
- **Fix 8** was measured in turns on 27 December 2026, against the commit with fixes 1 to 7.

### Rejected

- **Board list picked apart by Postgres (part of fix 7).** On a quieter computer the median went from 20.7 to 23.1 ms, and the repeats disagreed. Postgres has to read the same large boards to build the outline, so the work moved instead of going away.
