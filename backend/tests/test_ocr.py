"""Scanned PDFs: pages that are pictures are read, pages with text are left alone."""

import pytest
from fpdf import FPDF
from PIL import Image, ImageDraw, ImageFont

from app.rag import ingest, ocr
from app.rag.chunk import chunk_sections
from app.rag.parse import Section, _parse_pdf

SCAN = "The mitochondria make energy\nfor the living cell\nand release carbon dioxide"
TYPED = "This page has real text in it, long enough that nobody would take it for a scanned page."

needs_tesseract = pytest.mark.skipif(ocr.tesseract() is None, reason="Tesseract not installed")


def picture(words: str, turned: int = 0) -> Image.Image:
    img = Image.new("L", (1654, 2339), 255)
    draw = ImageDraw.Draw(img)
    for i in range(4):  # several lines, as on a real page: enough to tell which way is up
        spot = (150, 200 + i * 400)
        draw.multiline_text(spot, words, 0, ImageFont.load_default(size=60), spacing=30)
    return img.rotate(turned, expand=True)


def pdf(path, *pages: str | Image.Image):
    doc = FPDF()
    doc.set_font("Helvetica", size=12)
    for p in pages:
        doc.add_page()
        if isinstance(p, str):
            doc.multi_cell(0, 8, p)
        else:
            doc.image(p, x=0, y=0, w=210, h=297, keep_aspect_ratio=True)
    doc.output(str(path))
    return path


@needs_tesseract
@pytest.mark.parametrize("turned", [0, 90, 180])
def test_a_scanned_page_is_read_even_when_turned(tmp_path, turned):
    [section] = _parse_pdf(pdf(tmp_path / "scan.pdf", picture(SCAN, turned)))
    assert "mitochondria make energy" in section.text and "carbon dioxide" in section.text
    assert section.page == 1


@needs_tesseract
def test_a_mixed_pdf_keeps_its_page_numbers_and_drops_blank_pages(tmp_path):
    path = pdf(tmp_path / "mixed.pdf", TYPED, "", picture(SCAN), "Scanned by an app", TYPED)
    found = {s.page: s.text for s in _parse_pdf(path)}
    assert sorted(found) == [1, 3, 4, 5]
    assert found[1] == found[5] == TYPED
    assert "mitochondria" in found[3]
    assert found[4] == "Scanned by an app"  # little text is still text


def test_a_normal_pdf_is_never_read_as_pictures(tmp_path, monkeypatch):
    def never(*args):
        raise AssertionError("OCR ran on a page that has text")

    monkeypatch.setattr(ocr, "read_pages", never)
    found = _parse_pdf(pdf(tmp_path / "typed.pdf", TYPED, TYPED))
    assert [(s.page, s.text) for s in found] == [(1, TYPED), (2, TYPED)]


def test_without_tesseract_the_typed_pages_count_and_the_others_are_named(tmp_path, monkeypatch):
    monkeypatch.setattr(ocr, "tesseract", lambda: None)
    monkeypatch.setattr(ingest, "tesseract", lambda: None)
    found = _parse_pdf(pdf(tmp_path / "mixed.pdf", picture(SCAN), "", TYPED))
    assert [c.page for c in chunk_sections(found)] == [3]
    note = ingest.unread_note(found)
    assert note and "page 1." in note and "Install Tesseract" in note


def test_a_page_tesseract_fails_on_does_not_stop_the_rest(tmp_path, monkeypatch):
    monkeypatch.setattr(ocr, "tesseract", lambda: str(tmp_path / "missing.exe"))
    found = _parse_pdf(pdf(tmp_path / "scan.pdf", picture(SCAN), TYPED))
    assert found == [Section("", "", 1), Section(TYPED, "", 2)]


@needs_tesseract
def test_a_photo_without_words_adds_no_noise(tmp_path):
    photo = Image.radial_gradient("L").resize((800, 600))
    found = _parse_pdf(pdf(tmp_path / "photo.pdf", photo, TYPED))
    assert found == [Section("", "", 1), Section(TYPED, "", 2)]
    assert ingest.unread_note([Section("a", "", 1)]) is None
