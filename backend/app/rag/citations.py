"""Does a cited sentence say what its passage says? A second, small model compares them."""

import re
import uuid
from typing import Literal

from langchain_core.messages import HumanMessage, SystemMessage
from pydantic import BaseModel
from sqlalchemy import select

from app.db import Session
from app.llm import complete_structured
from app.models import Chunk
from app.prompts import load_prompt

PASSAGE_CHARS = 1800  # per passage given to a model; keeps one turn inside the token budget
MAX_CLAIMS = 12  # keeps one check well inside Groq's tokens per minute
_CITE = re.compile(r"\[(\d{1,2})\]")
_CODE = re.compile(r"```.*?```", re.S)
# a sentence ends at . ! ? and takes the citations written after it: "It is fast. [1]"
_SENTENCE = re.compile(r".+?(?:[.!?](?:\s*\[\d{1,2}\])*(?=\s|$)|$)")


class Unbacked(BaseModel):
    sentence: int
    why: str  # first: the model says what it found before it names the problem
    problem: Literal["contradicts", "adds"]


class Check(BaseModel):
    not_backed: list[Unbacked]


def cited_sentences(text: str) -> list[tuple[str, list[int]]]:
    """Each sentence of an answer that cites something, with the passage numbers it cites."""
    out = []
    for line in _CODE.sub("", text).splitlines():
        if line.startswith("*Sources consulted:*"):
            continue  # added by us when the model cited nothing; it claims nothing
        line = re.sub(r"<br\s*/?>", " ", line)
        line = re.sub(r"^(\W*\d{1,2})\.(?=\s)", r"\1)", line)  # "1. " numbers a list item
        row = line.lstrip().startswith("|")  # a table row makes one claim, across its cells
        for part in [line] if row else [m.group() for m in _SENTENCE.finditer(line)]:
            cites = [int(n) for n in _CITE.findall(part)]
            said = re.sub(r"\s+([.!?,;:])", r"\1", _CITE.sub("", part))
            said = re.sub(r"\s*\|\s*", "; " if row else " ", said).replace("**", "").strip(" -*;#")
            if cites and re.search(r"\w", said):
                out.append((said, sorted(set(cites))))
    return out[:MAX_CLAIMS]


async def unbacked(
    claims: list[tuple[str, list[int]]], passages: dict[int, str]
) -> dict[int, Unbacked]:
    """The claims their cited passages do not back, by index into `claims`."""
    text, digest = load_prompt("citation_check")
    used = {n for _, cites in claims for n in cites}
    shown = "\n\n".join(f"[{n}] {passages[n]}" for n in sorted(used & passages.keys()))
    asked = "\n".join(
        f"{i}. (cites {', '.join(f'[{n}]' for n in cites)}) {said}"
        for i, (said, cites) in enumerate(claims, start=1)
    )
    result, _, _ = await complete_structured(
        "citation_check",
        [SystemMessage(text), HumanMessage(f"Passages:\n{shown}\n\nSentences:\n{asked}")],
        Check,
        prompt_name="citation_check",
        prompt_hash=digest,
        agent="researcher",
    )
    return {u.sentence - 1: u for u in result.not_backed if 1 <= u.sentence <= len(claims)}


async def check_answer(text: str, sources: list[dict]) -> tuple[str, str]:
    """(what was done, for the steps; a warning to put under the answer), or two empty strings.

    Only a contradiction is worth a warning. Tutors also add true words the passage does not have;
    warning about those too would teach people to ignore it, so they are only counted."""
    async with Session() as db:
        rows = await db.execute(
            select(Chunk.id, Chunk.text).where(
                Chunk.id.in_([uuid.UUID(s["chunk_id"]) for s in sources])
            )
        )
        texts = {str(i): t[:PASSAGE_CHARS] for i, t in rows}
    passages = {s["n"]: texts[s["chunk_id"]] for s in sources if s["chunk_id"] in texts}
    claims = [
        (said, known)
        for said, cites in cited_sentences(text)
        if (known := [n for n in cites if n in passages])
    ]
    if not claims:
        return "", ""
    found = await unbacked(claims, passages)
    lines = []
    for i, u in sorted(found.items()):
        if u.problem != "contradicts":
            continue
        said, cites = claims[i]
        quote = said if len(said) <= 120 else said[:119].rstrip() + "…"
        reason = re.sub(r"[\[\]()<>*_`#|]", "", " ".join(u.why.split()))[:160]
        lines.append(f"- “{quote}” {''.join(f'[{n}]' for n in cites)}: {reason}")
    step = f"Compared {len(claims)} cited sentence{'s' if len(claims) != 1 else ''} with your files"
    if extra := len(found) - len(lines):
        step += f"; {extra} say{'s' if extra == 1 else ''} more than the passage"
    note = "\n\n*This may not match its source. Open the passage to check:*\n" + "\n".join(lines)
    return step, note if lines else ""
