"""Read scanned PDF pages: a scan is a picture of a page, with no text in it to extract.

Tesseract does the reading on this computer, so nothing is sent anywhere. It is optional: without
it, scanned pages are reported as not read."""

import io
import logging
import os
import re
import shutil
import subprocess
from pathlib import Path

log = logging.getLogger(__name__)

DPI = 300  # what Tesseract reads best
MAX_SIDE = 5000  # pixels; a poster-sized page is drawn smaller instead of filling the memory
PAGE_SECONDS = 60


def tesseract() -> str | None:
    """The program: from PATH, or where its Windows installer puts it (it does not touch PATH)."""
    usual = Path(os.environ.get("PROGRAMFILES", "")) / "Tesseract-OCR" / "tesseract.exe"
    return shutil.which("tesseract") or (str(usual) if usual.is_file() else None)


def read_pages(path: Path, numbers: list[int]) -> dict[int, str]:
    """What the pages (counted from 1) that hold a picture say: "" when it could not be read.

    shortcut: one page at a time, 1 to 4 seconds each; read several at once if long scans drag."""
    import pypdfium2
    from pypdfium2.raw import FPDF_PAGEOBJ_IMAGE

    program = tesseract()
    out: dict[int, str] = {}
    pdf = pypdfium2.PdfDocument(path)
    try:
        for n in numbers:
            page = pdf[n - 1]
            if next(page.get_objects(filter=[FPDF_PAGEOBJ_IMAGE]), None) is None:
                continue  # an empty page, or a few typed words
            out[n] = ""
            if program is None:
                continue
            scale = min(DPI / 72, MAX_SIDE / max(page.get_size()))
            png = io.BytesIO()
            page.render(scale=scale, grayscale=True).to_pil().save(png, "PNG")
            try:
                run = subprocess.run(
                    # psm 1: also notices a page that was scanned sideways or upside down
                    [program, "stdin", "stdout", "--dpi", str(round(scale * 72)), "--psm", "1"],
                    input=png.getvalue(),
                    capture_output=True,
                    timeout=PAGE_SECONDS,
                    check=True,
                )
            except (subprocess.SubprocessError, OSError) as e:
                log.warning("page %d could not be read: %s", n, type(e).__name__)
                continue
            text = run.stdout.decode("utf-8", "replace").strip("\f\n ")
            if len(re.findall(r"[^\W\d_]{3,}", text)) >= 3:  # less is noise from a photo or stain
                out[n] = text
    finally:
        pdf.close()
    return out
