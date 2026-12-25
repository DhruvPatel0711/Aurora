"""How often is the citation check right? Runs it on hand-labelled sentences (citations.json).

    cd backend
    uv run python ../evals/citations.py

Twelve calls to the small Groq model, about 15,000 tokens: two to three minutes at the free limit.
"""

import asyncio
import json
import re
import sys
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "backend"))

from app.rag.citations import unbacked  # noqa: E402

CORPUS = HERE.parent / "backend" / "tests" / "corpus"


def passage(file: str, heading: str) -> str:
    text = (CORPUS / file).read_text(encoding="utf-8")
    found = re.search(rf"^## {re.escape(heading)}\n(.+?)(?=^## |\Z)", text, re.M | re.S)
    assert found, f"{file} has no section {heading}"
    return found.group(1).strip()


async def main() -> None:
    n: Counter[str] = Counter()
    for answer in json.loads((HERE / "citations.json").read_text(encoding="utf-8")):
        passages = {
            i: passage(p["file"], p["heading"]) for i, p in enumerate(answer["passages"], start=1)
        }
        claims = [(s["text"], [s["cites"]]) for s in answer["sentences"]]
        flagged = await unbacked(claims, passages)
        for i, s in enumerate(answer["sentences"]):
            absent = s.get("kind") in ("not in passage", "wrong passage")
            truth = "backed" if s["backed"] else "adds" if absent else "contradicts"
            said = flagged[i].problem if i in flagged else "backed"
            n[f"{truth} -> {said}"] += 1
            if said != truth:
                why = flagged[i].why if i in flagged else ""
                print(f"{truth}, judged {said}: {s['text']}  {why}")
    right = n["contradicts -> contradicts"]
    warnings = sum(v for k, v in n.items() if k.endswith("-> contradicts"))
    wrong = sum(v for k, v in n.items() if k.startswith("contradicts ->"))
    same = sum(v for k, v in n.items() if len(set(k.split(" -> "))) == 1)
    print(dict(n))
    print(f"warnings that are right: {right}/{warnings}; contradictions caught: {right}/{wrong}; "
          f"all: {same}/{n.total()}")  # fmt: skip


if __name__ == "__main__":
    asyncio.run(main())
