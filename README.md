# Aurora

**An AI tutor that runs on your own computer and draws what it explains.** Ask about binary search, DNS or a quadratic and it answers from your own notes with citations, builds an interactive visual you can step through, quizzes you one question at a time and brings the questions back just before you would forget them. Free models only (Groq, Gemini, a local Ollama as the last resort); your chats and files stay in a local Postgres.

[![The Aurora homepage: ask anything, or change a number and watch the graph move. Click to watch the tour.](assets/screens/home-thumbnail.png)](assets/aurora-tour.mp4)

**▶ [Watch the 50-second tour](assets/aurora-tour.mp4)** (no sound): a graph you can change, a lesson step by step, a queue that overflows, a quiz, the board.

![A chat with an interactive visual beside it](assets/screens/chat-split-dark.png)

| | |
|---|---|
| ![The DNS scene stepping through](assets/screens/scene-steps.gif) | ![The same scene in light](assets/screens/scene-light.png) |
| **Visuals**: a scene engine draws isometric diagrams from a JSON Schema the model writes, checked before it reaches you; narrated steps, voice, captions | **Two colours on black and white**: four palettes, light and dark |
| ![One question at a time](assets/screens/quiz-dark.png) | ![On a phone](assets/screens/phone-dark.png) |
| **Quizzes** one question at a time: right or wrong at once, *Explain this*, *Next*; spaced review (FSRS) | **On your phone** over the same Wi-Fi, with a QR code and an off switch |

## What it does

- **An agent, not one prompt.** A LangGraph tutor decides when to search your materials, make a quiz, solve maths, read a link or draw a visual; a collapsible line under each answer shows the steps it took.
- **Your materials.** PDFs (scanned pages too, read on your computer by Tesseract), slides, spreadsheets, e-books, web pages, pictures (described by a vision model), audio and video (local Whisper). Split by heading (PDFs by page), embedded locally (`nomic-embed-text`), searched with pgvector plus full-text search merged by Reciprocal Rank Fusion. Type `@` to point a question at one file. After an answer, a small model compares each cited sentence with its passage and puts a note under the answer when they disagree.
- **Visuals.** The model writes a scene (elements, relations, zones, steps, variables); a JSON Schema plus cross-reference checks (Ajv, shared by browser and backend) reject a broken one before it is shown, and the model gets the errors to fix. Isometric or flat, narrated, shareable as one offline HTML file.
- **Draw and ask.** Circle or point at part of a visual, a picture or a blank page and ask about it. `evals/doodle.py` checks the marks mean something to the model: three vision models each named the marked item in 6 of 6 test pictures.
- **Boards.** Any chat opens as an infinite canvas (React Flow) of notes, visuals, quizzes and files, with undo, restore points and export.
- **Learning loop.** Quizzes and practice become flashcards scheduled with FSRS; the tutor offers a short review when you open a chat.
- **Accounts.** Each person logs in and sees only their own chats, boards, files, visuals and profile. The first account is made on the computer running the tutor; it gets whatever is already there, and controls phone access and backups. Everyone shares your model quota, so each person gets 100 model requests an hour (`QUESTIONS_PER_HOUR` in `.env`). Anyone can download all their data as one zip.
- **Your own API keys.** Everyone can add their own keys under Personalization, "AI and keys" (Groq, Google Gemini, OpenAI, Mistral, OpenRouter, Claude, or any company that speaks the OpenAI format), and choose who answers each need: answers, visuals, helper jobs, pictures and speech. Only their own account uses them, and each key has a daily limit. The keys in `.env` answer for everyone else, and take over when an own key fails. Own keys work only after one "I agree" on the privacy page.
- **Free-tier friendly.** Calls are paced against Groq's per-minute token limit, fall back to Gemini and then Ollama, and are logged in `llm_calls`.
- **More than one server process.** The token count, failed logins, running answers and the queue of files to read are in Postgres, so a second backend shares them, and a file whose server stopped is read by another. Two backends on one computer were tested, not a load balancer.
- **What leaves your computer**: to answer you, the tutor sends these to a model at Groq or Google Gemini, or first to the company of your own key: your messages and quiz answers, your pictures, passages from your files that may fit the question, the contents of a board you ask from, and your learner profile. What you say into the microphone goes to Groq, or to your own company, to be written down; uploaded audio and video are transcribed on your computer. A local Ollama model sends nothing. Chats, boards, files and your profile are stored in the local Postgres database; a daily dump, with a zip of the uploaded files, goes to `backups/`. Other accounts cannot see them, but whoever runs the computer can open the database and the dumps.

**Checked by** 217 backend tests, 344 frontend unit tests, 65 Playwright browser tests (with axe accessibility checks), CI on every push, and evals that run the real models (22 lesson topics, the doodle check, 60 labelled citations, planted instructions).

**Stack**: FastAPI, LangGraph, PostgreSQL + pgvector, React 19 + Vite + TypeScript, React Flow, KaTeX, Kokoro (local voice), Whisper. MIT licence.

## Requirements

- Python 3.12 with [uv](https://docs.astral.sh/uv/), Node.js 20 or newer
- PostgreSQL 16 or newer with the [pgvector](https://github.com/pgvector/pgvector) extension
- [Ollama](https://ollama.com) with `nomic-embed-text` (`ollama pull nomic-embed-text`); optionally `qwen3:4b` as an offline fallback
- Free API keys from [Groq](https://console.groq.com) and [Google AI Studio](https://aistudio.google.com)

## Setup

1. **Database.** Install pgvector (on Windows it is built from source; see its README), then, as a superuser:

   ```sql
   CREATE ROLE tutor LOGIN PASSWORD 'choose-a-password';
   CREATE DATABASE tutor OWNER tutor;
   \c tutor
   CREATE EXTENSION vector;
   ```

2. **Settings.** Copy `.env.example` to `.env` and fill in the keys and `DATABASE_URL`. `.env` is git-ignored.
3. **Backend.** `cd backend`, then `uv sync` and `uv run alembic upgrade head`.
4. **Frontend.** `cd frontend`, then `npm install`.
5. **Scene checker.** `cd frontend`, then `npm run build:validator`. The backend runs this Node command to check scenes with exactly the rules the browser uses (its tests skip themselves until it is built).
6. **Share page** (optional). `cd frontend`, then `npm run build:share`. A scene can then be saved as one HTML file that opens offline.
7. **Natural voice** (optional). Download `kokoro-v1.0.onnx` (about 325 MB) and `voices-v1.0.bin` (about 28 MB) from the [kokoro-onnx releases](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0) into `data/models/`. The page then offers a voice picker; without the files it keeps using the browser's own voice. On an NVIDIA card the backend uses CUDA automatically (about 3x faster than real time); otherwise the CPU is about 2x slower than real time.
8. **PDF and Excel values** (optional). Install [LibreOffice](https://www.libreoffice.org) (`winget install TheDocumentFoundation.LibreOffice`). PDF export and calculated Excel totals need it.
9. **Scanned PDFs** (optional). Install [Tesseract](https://tesseract-ocr.github.io/tessdoc/Installation.html) (`winget install UB-Mannheim.TesseractOCR`, `brew install tesseract` or `apt install tesseract-ocr`). It reads English pages; without it, the Library names the pages that were not read.

## Run

Backend (http://127.0.0.1:8000):

```powershell
cd backend
uv run uvicorn app.main:app --reload --reload-dir app --reload-dir prompts --loop asyncio:SelectorEventLoop
```

The `--loop` option is needed on Windows only (the Postgres driver cannot use the default event loop there); on macOS and Linux leave it out.

Frontend (http://localhost:5173, proxies `/api` and `/ws` to the backend):

```powershell
cd frontend
npm run dev
```

After an update, run `uv run alembic upgrade head` in `backend/` first. Then open the app on this computer and create the first account. People's own API keys are encrypted (AES-256-GCM) with a key in `data/own-keys.key`, which Aurora makes when the first one is saved. That file is in no backup, on purpose: a stolen backup then opens no key. If it is lost, everyone pastes their own keys again and nothing else is lost; to move Aurora to another computer, copy it as well. Whoever runs the computer has both the file and the database, so they could read the keys. `OWN_KEYS_FILE` in `.env` puts the file somewhere else.

Forgot a password? `uv run python scripts/reset_password.py USERNAME`, in `backend/`.

Two optional scripts for the database, both run in `backend/`:

- `uv run python scripts/check_restore.py` restores the newest backup into a temporary, separate Postgres server, compares the row counts, checks that every uploaded file is in the backup's zip, and deletes it again.
- `uv run python scripts/limit_db_user.py` gives the app a database user that can read and write rows but cannot create, change or drop tables. It asks for the password of the `postgres` user. Migrations keep using the owner.

To try the app with several people, `uv run python scripts/seed.py --users` (in `backend/`) makes `admin` (the first account, if nobody has claimed it), `anna` and `ben`. Their passwords are made up and saved in `.env` as `SEED_ADMIN_PASSWORD` and so on.

The app speaks plain http, which is fine on this computer. On Wi-Fi, passwords travel unencrypted, and putting it on the internet needs HTTPS first.

## Use it from Claude (MCP)

`mcp/` is an MCP server that lets Claude draw with Aurora's scene engine, and needs only Node 20+: no Python, no database, no running app. Claude says what a diagram shows (parts, links, steps, narration); the server checks it with the app's own rules, and:

- **plays it inside the chat** in apps that show MCP Apps (Claude Desktop, claude.ai): steps, narration and turning, in the conversation;
- **saves it as one HTML file** in `~/Aurora/visuals/` that opens in any browser, offline (this is what you get in Claude Code, which runs in a terminal).

A scene with problems is not saved; Claude gets each problem and how to fix it, and tries again. A calculator also answers in words: its exact results (and a short table) come back as text, worked out by Aurora's engine, so a chat that cannot show sliders still gets the right numbers; the model writes formulas and never does the arithmetic.

Each lesson speaks in Aurora's voice (Kokoro, `af_heart`), and only that voice: the narration is spoken once when the diagram is drawn and kept inside it (about 50 KB per step as MP3), so it sounds the same in any browser, offline, and in the chat; no robotic browser voice ever stands in. The voice comes from a running Aurora (`AURORA_API_URL`) when there is one, otherwise from Kokoro inside the server, which downloads its model once (about 330 MB, into `~/Aurora/models`) and voices a five-step lesson in about 15 seconds on a laptop CPU. `AURORA_VOICE=off` makes silent diagrams.

| Tool | What it does |
|---|---|
| `draw_scene` | check a scene, play it in the chat, save it as a file |
| `get_template` | a working example to start from: `lesson`, `comparison`, `process` (a flat science diagram), `explorer`, `algorithm`, `calculator` (an SIP) or `probability` |
| `calculate` | exact results from a saved calculator for the learner's own numbers, without drawing |
| `list_visuals`, `get_visual` | find a saved diagram, open it to change it |

It is published on npm as [`aurora-mcp`](https://www.npmjs.com/package/aurora-mcp). Add it to Claude Code:

```powershell
claude mcp add aurora --scope user -- npx -y aurora-mcp
```

or to Claude Desktop's `claude_desktop_config.json`: `{ "mcpServers": { "aurora": { "command": "npx", "args": ["-y", "aurora-mcp"] } } }`. To run it from this repository instead: `npm ci --prefix frontend; npm ci --prefix mcp; npm run build --prefix mcp`, then point the command at `mcp/dist/server.js`. For a one-click Claude Desktop install, pack it as an MCP Bundle with `npx @anthropic-ai/mcpb pack mcp` (the manifest is `mcp/manifest.json`).

Every tool call is written to `~/Aurora/logs/mcp-calls.jsonl` (one JSON line: time, tool, arguments, result or error, milliseconds), for finding problems later. Settings: `AURORA_HOME` (where diagrams and the log go), `AURORA_MCP_LOG` (`off` turns the log off), `AURORA_API_URL` (a running Aurora, e.g. `http://localhost:8000`, to also save each diagram in the library of the first account). Tests: `cd mcp; npm test`.

## Checks

```powershell
cd backend; uv run ruff check .; uv run ruff format --check .; uv run ty check app; uv run pytest
cd frontend; npm run lint; npm run typecheck; npm test
npm run bench   # benchmarks A to F (jsdom)
npm run e2e     # browser tests with Playwright, using the Edge you already have (start the backend first; they use a throwaway account)
cd backend; uv run python scripts/spare_tests.py     # the backend tests on empty, throwaway databases
cd backend; uv run python scripts/browser_tests.py   # the same tests with their own backend, empty database and free ports, so nothing of yours is touched
```

The retrieval tests need Ollama running; they skip themselves otherwise.

## Evals

`evals/` holds 10 scripted conversations that run against the real models (this uses free-tier quota) and save a report in `evals/reports/`:

```powershell
cd backend; uv run python ../evals/run.py
```

`uv run python ../evals/citations.py` measures the citation check on 60 hand-labelled sentences. On 25 December 2026, 18 of its 18 warnings were right, and it caught 18 of 20 contradictions. The set is small and was written with the project, so read this as a sanity check.

`uv run python ../evals/injection.py` hides an order in a passage, a web page, a file's title, a board, the learner notes and a picture, and checks whether the tutor obeys it. On 26 December 2026 it obeyed none of 16. That lowers the risk; it does not prove a model cannot be fooled.

## Layout

```
backend/    FastAPI app: chat, documents, boards, review, devices; RAG (app/rag), agent (app/agent), lessons, prompts, migrations, tests
frontend/   React + Vite + TypeScript: chat, boards, the scene engine (src/engine, src/lab), e2e tests
mcp/        the MCP server for Claude: draws with the scene engine, plays in the chat (Node only)
evals/      scripted conversations, lesson topics and the doodle check, against the real models
assets/     README screenshots (frontend/scripts/screens.mjs makes them)
```
