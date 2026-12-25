"""Background ingestion: parse -> chunk -> embed -> store. Updates Document.status."""

import asyncio
import logging
import uuid
from pathlib import Path

from sqlalchemy import delete

from app.db import Session
from app.models import Chunk, Document
from app.rag.chunk import chunk_sections
from app.rag.embed import embed_documents
from app.rag.media import describe_image
from app.rag.ocr import tesseract
from app.rag.parse import Section, parse_file, parse_url
from app.users import OWNER_ID, current_id

log = logging.getLogger(__name__)


def unread_note(sections: list[Section]) -> str | None:
    """Tell the learner which pages the tutor does not know, instead of skipping them silently."""
    pages = [str(s.page) for s in sections if not s.text and s.page]
    if not pages:
        return None
    named = ", ".join(pages[:10]) + (f" and {len(pages) - 10} more" if len(pages) > 10 else "")
    fix = "" if tesseract() else " Install Tesseract (see the README) and add the file again."
    return f"Not read, because they are pictures without readable text: page {named}.{fix}"


async def ingest_document(document_id: uuid.UUID) -> None:
    try:
        async with Session() as db:
            doc = await db.get(Document, document_id)
            if doc is None:
                return
            kind, source, stored = doc.kind, doc.source, doc.stored_path

        if kind == "url":
            title, sections = await asyncio.to_thread(
                # only the owner may have this computer and its network read
                parse_url,
                source,
                current_id() != OWNER_ID,
            )
        elif kind == "image":
            assert stored is not None
            seen, sections = await describe_image(Path(stored))
            title = f"{seen} (picture)"
        else:
            assert stored is not None
            title = None
            sections = await asyncio.to_thread(parse_file, Path(stored), kind)

        chunks = chunk_sections(sections)
        if not chunks:
            if kind == "pdf" and tesseract() is None:
                raise ValueError(
                    "No text found. If these are scanned pages, install Tesseract (see the README) "
                    "and add the file again."
                )
            raise ValueError("no readable text found")

        # The heading path is part of what the chunk is about, so embed it with the text.
        embeddings = await embed_documents(
            [f"{c.heading_path}\n{c.text}" if c.heading_path else c.text for c in chunks]
        )

        async with Session() as db:
            doc = await db.get(Document, document_id, with_for_update=True)
            if doc is None:  # deleted while ingesting
                return
            # a second attempt replaces what the first one left
            await db.execute(delete(Chunk).where(Chunk.document_id == document_id))
            if title:
                doc.title = title[:300]
            db.add_all(
                Chunk(
                    document_id=document_id,
                    ordinal=i,
                    heading_path=c.heading_path,
                    page=c.page,
                    text=c.text,
                    token_count=c.token_count,
                    embedding=e,
                )
                for i, (c, e) in enumerate(zip(chunks, embeddings, strict=True))
            )
            doc.n_chunks = len(chunks)
            doc.status = "ready"
            doc.error = unread_note(sections)
            await db.commit()
    except Exception as e:  # noqa: BLE001 - any failure is shown to the user on the document
        log.exception("ingestion failed for %s", document_id)
        async with Session() as db:
            doc = await db.get(Document, document_id)
            if doc is not None:
                doc.status = "failed"
                # our own checks say what is wrong in plain words; anything else keeps its type
                doc.error = (str(e) if isinstance(e, ValueError) else f"{type(e).__name__}: {e}")[
                    :1000
                ]
                await db.commit()
