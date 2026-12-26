"""Made-up rows for the benchmarks: the same ones every time, for two people.

`now` is the size of the real database on 26 December 2026. `later` is a guess at a year of daily
use; a win that only shows there must be reported that way.
"""

import copy
import hashlib
import json
import uuid
from pathlib import Path

import psycopg
from psycopg.types.json import Jsonb

SIZES = {
    "now": {"chats": 65, "messages": 2, "long": 7, "boards": 10, "blocks": 4, "scenes": 6},
    "later": {"chats": 500, "messages": 8, "long": 40, "boards": 60, "blocks": 15, "scenes": 150},
}
TOKEN = "bench-session-token"


def _id(*parts: object) -> str:
    return str(uuid.uuid5(uuid.NAMESPACE_URL, "/".join(map(str, parts))))


PEOPLE = [_id("user", i) for i in range(2)]
SHORT_CHAT, LONG_CHAT = _id("chat", 0, 1), _id("chat", 0, 0)
BIG_BOARD = _id("board", 0, 0)
LESSONS = ("dns-lesson", "load-balancer-lesson", "latency-lesson", "sorting-cost-lesson")
ANSWER = """Binary search finds a value in a **sorted** list by halving the part still to search.

1. Look at the middle item.
2. If it is the target, stop. If the target is smaller, keep the left half; otherwise, the right.
3. Repeat on that half.

Each step throws away half the list, so $n$ items take at most $\\lceil \\log_2 n \\rceil$ looks:

$$T(n) = T(n/2) + O(1) = O(\\log n)$$

```python
def find(items, target):
    low, high = 0, len(items) - 1
    while low <= high:
        middle = (low + high) // 2
        if items[middle] == target:
            return middle
        if items[middle] < target:
            low = middle + 1
        else:
            high = middle - 1
    return None
```

| Items | Looks |
|---|---|
| 1,000 | 10 |
| 1,000,000 | 20 |
"""


def fill(address: str, size: str, repo: Path) -> None:
    n = SIZES[size]
    folder = repo / "frontend/src/fixtures/scenes"
    lessons = [json.loads((folder / f"{x}.json").read_text(encoding="utf-8")) for x in LESSONS]

    def scene(i: int) -> dict:
        made = copy.deepcopy(lessons[i % len(lessons)])
        made["metadata"]["title"] = f"{made['metadata']['title']} {i}"
        return made

    with psycopg.connect(address) as db, db.cursor() as cur:
        for p, person in enumerate(PEOPLE):
            cur.execute("INSERT INTO users (id, username) VALUES (%s, %s)", (person, f"bench{p}"))
            chats, messages, boards = [], [], []
            for c in range(n["chats"]):
                chat = _id("chat", p, c)
                chats.append((chat, person, f"How does topic {c} work?", chat, f"{c} hours"))
                for m in range(n["long"] if c == 0 else n["messages"]):
                    answer = m % 2 == 1
                    lesson = Jsonb(scene(m)) if answer and m % 8 == 5 else None
                    text = ANSWER if answer else f"Question {m}: how does binary search work?"
                    messages.append(
                        (_id("message", p, c, m), chat, "assistant" if answer else "user", text,
                         lesson, f"{c} hours", f"{n['long'] - m} seconds")
                    )  # fmt: skip
            for b in range(n["boards"]):
                blocks = [
                    {"id": f"b{i}", "type": "scene", "x": i * 400, "y": 0, "w": 600, "h": 500,
                     "data": {"scene": scene(b * 10 + i)}}
                    if i < min(4, n["blocks"]) and (b == 0 or i < 2)
                    else {"id": f"b{i}", "type": "note", "x": i * 400, "y": 600, "w": 300, "h": 200,
                          "data": {"text": ANSWER}}
                    for i in range(n["blocks"])
                ]  # fmt: skip
                doc = {"schemaVersion": 1, "view": {"x": 0, "y": 0, "zoom": 1}, "blocks": blocks, "edges": []}  # fmt: skip
                boards.append((_id("board", p, b), _id("chat", p, b), f"Board {b}", Jsonb(doc)))
            cur.executemany(
                "INSERT INTO conversations (id, user_id, title, langgraph_thread_id, updated_at)"
                " VALUES (%s, %s, %s, %s, now() - %s::interval)",
                chats,
            )
            cur.executemany(
                "INSERT INTO messages (id, conversation_id, role, content, fallback_used, lesson,"
                " created_at) VALUES (%s, %s, %s, %s, false, %s,"
                " now() - %s::interval - %s::interval)",
                messages,
            )
            cur.executemany(
                "INSERT INTO boards (id, conversation_id, title, doc, version)"
                " VALUES (%s, %s, %s, %s, 1)",
                boards,
            )
            cur.executemany(
                "INSERT INTO saved_scenes (id, user_id, title, kit, digest, scene)"
                " VALUES (%s, %s, %s, 'network', %s, %s)",
                [(_id("scene", p, i), person, f"Scene {i}",
                  hashlib.sha256(f"{p}/{i}".encode()).hexdigest(), Jsonb(scene(i)))
                 for i in range(n["scenes"])],
            )  # fmt: skip
            cur.executemany(
                "INSERT INTO flashcards (id, board_id, block_id, item, front, back, topic)"
                " VALUES (%s, %s, 'quiz', %s, 'What does each look halve?', 'What is left', 'search')",
                [(_id("card", p, i), _id("board", p, i % n["boards"]), i)
                 for i in range(n["boards"] * 2)],
            )  # fmt: skip
            cur.executemany(
                "INSERT INTO documents (id, user_id, kind, title, source, status, n_chunks)"
                " VALUES (%s, %s, 'pdf', %s, 'notes.pdf', 'ready', 10)",
                [
                    (_id("file", p, i), person, f"Notes {i}")
                    for i in range(max(5, n["boards"] // 2))
                ],
            )
        cur.execute(
            "INSERT INTO login_sessions (token_hash, user_id, expires_at)"
            " VALUES (%s, %s, now() + interval '30 days')",
            (hashlib.sha256(TOKEN.encode()).hexdigest(), PEOPLE[0]),
        )
    with psycopg.connect(address, autocommit=True) as db:
        db.execute("VACUUM ANALYZE")
