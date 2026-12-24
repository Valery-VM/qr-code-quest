# -*- coding: utf-8 -*-
"""
printable QR quest sheets
=========================

Builds printable sheets (A4 by default) with QR codes that carry a big ordinal
number **inside a blank centre**. Typical use: a treasure hunt where every code
reveals a place/item, and the number in the middle tells which code comes next.

Everything is produced locally with the `qrcode` library: no third-party QR
service is involved, so the phrases never leave your computer.

Key ideas
---------
* every code has the *same* size (the smallest QR version that fits the longest
  phrase, so the sheet looks uniform);
* error correction level **H** (recovers up to ~30% of the data), which is what
  makes the blank centre possible;
* the centre is cleared only as much as needed and never touches the function
  patterns (finders, timing, alignment, format/version info) — this is checked
  programmatically for every version;
* a thin frame is drawn exactly on the code border, so cutting the sheet keeps
  the whole quiet zone.

Usage
-----
    python qr_page.py                      # reads phrases.txt (or phrases.example.txt)
    python qr_page.py --phrases my.txt --cols 3 --rows 4
    python qr_page.py --help
"""

from __future__ import annotations

import argparse
import os
import sys

import numpy as np
import qrcode
from PIL import Image, ImageDraw
from qrcode.constants import (
    ERROR_CORRECT_H,
    ERROR_CORRECT_L,
    ERROR_CORRECT_M,
    ERROR_CORRECT_Q,
)
from qrcode.exceptions import DataOverflowError
from qrcode.util import PATTERN_POSITION_TABLE
from reportlab.lib.pagesizes import A4, A5, LETTER
from reportlab.lib.units import mm
from reportlab.pdfgen import canvas

# --------------------------------------------------------------------------- #
# defaults
# --------------------------------------------------------------------------- #

DEFAULTS = {
    "module_px": 18,      # pixels per QR module; 18 px @300 dpi = 1.52 mm
    "dpi": 300,
    "quiet": 4,           # quiet zone, in modules
    "cols": 2,
    "rows": 4,
    "margin_mm": 5.0,
    "border_mm": 0.25,    # frame width
    "padding": 1,         # blank modules between the number and the pattern
}

PAGE_SIZES = {"a4": A4, "a5": A5, "letter": LETTER}
ECC_LEVELS = {
    "l": ERROR_CORRECT_L,
    "m": ERROR_CORRECT_M,
    "q": ERROR_CORRECT_Q,
    "h": ERROR_CORRECT_H,
}

# The largest blank centre the codes were measured to survive, as a fraction of
# the whole code. Error correction H recovers ~30% of the *codewords*, but a
# solid blank square concentrates the damage in a few blocks, so the practical
# limit is lower. Decoding the rendered images gave:
#
#     version 4, 13x13 (15.5%)  -> reads
#     version 5, 13x13 (12.3%)  -> reads
#     version 5, 15x15 (16.4%)  -> reads
#     version 5, 17x17 (21.1%)  -> reads
#     version 4, 15x15 (20.7%)  -> does NOT read
#     version 5, 19x19 (26.4%)  -> does NOT read
#
# A fifth of the code keeps every layout we ship comfortably inside the safe
# side; bigger centres need --allow-large-centre and a check with verify.py.
MAX_CLEARED = 0.20

# 5x7 bitmap font for the digits of the ordinal number
GLYPHS = {
    "0": [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
    "1": ["..#..", ".##..", "..#..", "..#..", "..#..", "..#..", ".###."],
    "2": [".####", "#...#", "....#", "...#.", "..#..", ".#...", "#####"],
    "3": ["####.", "....#", "....#", ".###.", "....#", "....#", "####."],
    "4": ["#...#", "#...#", "#...#", "#####", "....#", "....#", "....#"],
    "5": ["#####", "#....", "####.", "....#", "....#", "#...#", ".###."],
    "6": ["..##.", ".#...", "#....", "####.", "#...#", "#...#", ".###."],
    "7": ["#####", "....#", "...#.", "..#..", ".#...", ".#...", ".#..."],
    "8": [".###.", "#...#", "#...#", ".###.", "#...#", "#...#", ".###."],
    "9": [".###.", "#...#", "#...#", ".####", "....#", "...#.", ".##.."],
}
GLYPH_H = 7
GLYPH_W = 5
GLYPH_GAP = 1


# --------------------------------------------------------------------------- #
# QR internals
# --------------------------------------------------------------------------- #

def reserved_modules(version: int) -> set[tuple[int, int]]:
    """Modules occupied by QR function patterns — they must never be cleared."""
    n = 17 + 4 * version
    res: set[tuple[int, int]] = set()

    # finders + separators + format info: reserve 9x9 in three corners
    for r in range(9):
        for c in range(9):
            res.add((r, c))
            res.add((r, n - 1 - c))
            res.add((n - 1 - r, c))

    # timing patterns
    for i in range(n):
        res.add((6, i))
        res.add((i, 6))

    # alignment patterns
    for r in PATTERN_POSITION_TABLE[version - 1]:
        for c in PATTERN_POSITION_TABLE[version - 1]:
            if (r <= 8 and c <= 8) or (r <= 8 and c >= n - 9) or (r >= n - 9 and c <= 8):
                continue                      # overlaps a finder corner
            for dr in range(-2, 3):
                for dc in range(-2, 3):
                    res.add((r + dr, c + dc))

    # the dark module
    res.add((4 * version + 9, 8))

    # version information (v7+)
    if version >= 7:
        for i in range(6):
            for j in range(3):
                res.add((i, n - 11 + j))
                res.add((n - 11 + j, i))
    return res


def max_clear_square(version: int) -> int:
    """Largest odd square in the centre of the code that touches no function pattern."""
    n = 17 + 4 * version
    res = reserved_modules(version)
    c = (n - 1) // 2
    for size in range(n if n % 2 else n - 1, 0, -2):
        lo = c - size // 2
        hi = lo + size - 1
        if any((r, cc) in res for r in range(lo, hi + 1) for cc in range(lo, hi + 1)):
            continue
        return size
    return 0


def glyph_rows(number: int) -> list[str]:
    """The ordinal number as a list of 5x7 rows."""
    parts = [GLYPHS[ch] for ch in str(number)]
    return [("." * GLYPH_GAP).join(p[r] for p in parts) for r in range(GLYPH_H)]


def needed_clear(number: int, padding: int) -> int:
    """Blank square size required to draw this number with the given padding."""
    rows = glyph_rows(number)
    return max(len(rows), len(rows[0])) + 2 * padding


def choose_version(payloads: list[str], ecc: int, clear: int) -> int:
    """Smallest QR version that fits every phrase and allows a `clear` blank centre."""
    longest = max(payloads, key=lambda p: len(p.encode("utf-8")))
    for version in range(1, 41):
        if max_clear_square(version) < clear:
            continue
        qr = qrcode.QRCode(version=version, error_correction=ecc, border=0)
        qr.add_data(longest)
        try:
            qr.make(fit=False)
        except DataOverflowError:
            continue
        return version
    raise SystemExit("no QR version fits these phrases")


def build_matrix(payload: str, number: int, version: int, ecc: int,
                 clear: int) -> np.ndarray:
    """QR matrix with a blank centre and the ordinal number drawn inside it."""
    qr = qrcode.QRCode(version=version, error_correction=ecc, border=0)
    qr.add_data(payload)
    qr.make(fit=False)
    m = np.array(qr.get_matrix(), dtype=bool)
    n = m.shape[0]

    c = n // 2
    lo = c - clear // 2
    hi = lo + clear - 1
    assert max_clear_square(version) >= clear, "centre overlaps function patterns"
    m[lo:hi + 1, lo:hi + 1] = False

    glyph = glyph_rows(number)
    gh, gw = len(glyph), len(glyph[0])
    oy = lo + (clear - gh) // 2
    ox = lo + (clear - gw) // 2
    for dy, line in enumerate(glyph):
        for dx, ch in enumerate(line):
            if ch == "#":
                m[oy + dy, ox + dx] = True
    return m


def render_png(matrix: np.ndarray, path: str, module_px: int, quiet: int) -> int:
    """Save the matrix as a black-and-white PNG; returns the side length in px."""
    big = np.kron(matrix, np.ones((module_px, module_px), dtype=bool))
    full = np.pad(big, quiet * module_px, constant_values=False)
    img = np.where(full, 0, 255).astype(np.uint8)
    Image.fromarray(img).save(path)
    return img.shape[0]


# --------------------------------------------------------------------------- #
# sheet layout
# --------------------------------------------------------------------------- #

def compute_layout(side_mm: float, cols: int, rows: int, margin_mm: float,
                   page_mm: tuple[float, float]):
    """Where the codes sit on the sheet. Same formula is reused by verify.py.

    The gap is the same horizontally and vertically (looks tidy); it is limited
    by whichever direction runs out of room first, so the grid always fits
    inside the margins.
    """
    page_w, page_h = page_mm
    avail_w = page_w - 2 * margin_mm
    avail_h = page_h - 2 * margin_mm
    gap_x = (avail_w - cols * side_mm) / (cols - 1) if cols > 1 else 0.0
    gap_y = (avail_h - rows * side_mm) / (rows - 1) if rows > 1 else 0.0
    gap = min(gap_x, gap_y)
    grid_w = cols * side_mm + (cols - 1) * gap
    grid_h = rows * side_mm + (rows - 1) * gap
    left = (page_w - grid_w) / 2
    top = (page_h - grid_h) / 2
    return {"left": left, "top": top, "gap_x": gap, "gap_y": gap,
            "side": side_mm, "cols": cols, "rows": rows,
            "free_w": gap_x, "free_h": gap_y}


def cell_box(layout: dict, index: int) -> tuple[float, float, float]:
    """Top-left corner (mm) and side (mm) of the index-th cell on the sheet."""
    col, row = index % layout["cols"], index // layout["cols"]
    x = layout["left"] + col * (layout["side"] + layout["gap_x"])
    y = layout["top"] + row * (layout["side"] + layout["gap_y"])
    return x, y, layout["side"]


# --------------------------------------------------------------------------- #
# inputs
# --------------------------------------------------------------------------- #

def load_phrases(path: str) -> list[str]:
    with open(path, encoding="utf-8") as fh:
        items = [line.strip() for line in fh]
    items = [i for i in items if i and not i.startswith("#")]
    if not items:
        raise SystemExit(f"{path}: no phrases found")
    return items


def default_phrases_file() -> str:
    here = os.path.dirname(os.path.abspath(__file__))
    for name in ("phrases.txt", "phrases.example.txt"):
        candidate = os.path.join(here, name)
        if os.path.exists(candidate):
            return candidate
    raise SystemExit("phrases.txt not found; copy phrases.example.txt and edit it")


# --------------------------------------------------------------------------- #
# main
# --------------------------------------------------------------------------- #

def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(
        description="Printable sheets of QR codes with the number in a blank centre.",
        formatter_class=argparse.ArgumentDefaultsHelpFormatter)
    p.add_argument("--phrases", help="text file, one phrase per line")
    p.add_argument("--out", default="out", help="output directory")
    p.add_argument("--start", type=int, default=1,
                   help="ordinal number of the first code (continues an existing set)")
    p.add_argument("--page", default="a4", choices=sorted(PAGE_SIZES),
                   help="sheet size")
    p.add_argument("--cols", type=int, default=DEFAULTS["cols"])
    p.add_argument("--rows", type=int, default=DEFAULTS["rows"])
    p.add_argument("--module-px", type=int, default=DEFAULTS["module_px"],
                   help="pixels per QR module (18 px at 300 dpi = 1.52 mm)")
    p.add_argument("--dpi", type=int, default=DEFAULTS["dpi"],
                   help="resolution of the embedded code images")
    p.add_argument("--quiet", type=int, default=DEFAULTS["quiet"],
                   help="quiet zone, in modules")
    p.add_argument("--margin-mm", type=float, default=DEFAULTS["margin_mm"])
    p.add_argument("--border-mm", type=float, default=DEFAULTS["border_mm"],
                   help="cut frame width (0 = no frame)")
    p.add_argument("--ecc", default="h", choices=sorted(ECC_LEVELS),
                   help="error correction level; the blank centre needs h")
    p.add_argument("--padding", type=int, default=DEFAULTS["padding"],
                   help="blank modules around the number")
    p.add_argument("--no-png", action="store_true",
                   help="do not keep individual code images")
    p.add_argument("--no-preview", action="store_true",
                   help="do not write preview images")
    p.add_argument("--allow-large-centre", action="store_true",
                   help="build even if the blank centre is larger than the measured "
                        "safe limit — the codes may stop scanning, so check them with "
                        "verify.py before printing")
    args = p.parse_args(argv)

    phrases = load_phrases(args.phrases or default_phrases_file())
    payloads = [t[:1].upper() + t[1:] for t in phrases]
    ecc = ECC_LEVELS[args.ecc]
    start = args.start
    if start < 1:
        raise SystemExit("--start must be 1 or more")

    needed = max(needed_clear(n, args.padding)
                 for n in range(start, start + len(payloads)))
    version = choose_version(payloads, ecc, needed)
    if needed > max_clear_square(version):
        raise SystemExit(
            f"a {needed}x{needed} blank centre does not fit version {version}; "
            "use ECC h or shorter phrases")
    clear = needed
    if ecc != ERROR_CORRECT_H:
        print("warning: the blank centre reduces the readable area — ECC h is "
              "strongly recommended, other levels may not scan", file=sys.stderr)

    modules = 17 + 4 * version
    side_px = (modules + 2 * args.quiet) * args.module_px
    side_mm = side_px / args.dpi * 25.4

    cleared = clear * clear / (modules * modules)
    if cleared > MAX_CLEARED:
        if not args.allow_large_centre:
            raise SystemExit(
                f"the ordinal number needs a {clear}x{clear} module blank centre = "
                f"{cleared:.1%} of the code, which is more than error correction H "
                f"can absorb (about {MAX_CLEARED:.0%}; measured by decoding the "
                f"rendered images).\n"
                f"This is what happens when the numbers run to three digits, i.e. "
                f"with more than 99 items: keep the list under 100 items, or make "
                f"the glyphs narrower.\n"
                f"To build it anyway and check the result yourself, pass "
                f"--allow-large-centre.")
        print(f"warning: the blank centre is {cleared:.1%} of the code, above the "
              f"measured safe {MAX_CLEARED:.0%} — the codes may not scan; check them "
              f"with verify.py before printing", file=sys.stderr)

    page_mm = tuple(v / mm for v in PAGE_SIZES[args.page])
    layout = compute_layout(side_mm, args.cols, args.rows, args.margin_mm, page_mm)
    if layout["free_w"] < 0 or layout["free_h"] < 0:
        raise SystemExit(
            f"{args.cols}x{args.rows} codes of {side_mm:.1f} mm do not fit on "
            f"{args.page.upper()}: try fewer rows/columns or a smaller --module-px")

    per_page = args.cols * args.rows
    n_pages = (len(payloads) + per_page - 1) // per_page

    codes_dir = os.path.join(args.out, "codes")
    preview_dir = os.path.join(args.out, "preview")
    os.makedirs(args.out, exist_ok=True)
    if not args.no_png:
        os.makedirs(codes_dir, exist_ok=True)
    if not args.no_preview:
        os.makedirs(preview_dir, exist_ok=True)

    cleared = clear * clear / (modules * modules)
    print(f"phrases      : {len(payloads)}")
    print(f"QR version   : {version} ({modules}x{modules} modules), ECC {args.ecc.upper()}")
    if start != 1:
        print(f"numbers      : #{start} … #{start + len(payloads) - 1}")
    print(f"blank centre : {clear}x{clear} modules = {cleared:.1%} of the code "
          f"(ECC h recovers ~30% of the codewords)")
    print(f"code size    : {side_mm:.2f} x {side_mm:.2f} mm "
          f"({side_mm / (modules + 2 * args.quiet):.2f} mm per module)")
    print(f"sheet        : {args.page.upper()}, {args.cols}x{args.rows} = {per_page} codes, "
          f"{n_pages} page(s), gap {layout['gap_x']:.2f} mm")

    # --- individual codes ---------------------------------------------------
    pages: list[list[tuple[int, str, str]]] = []
    current: list[tuple[int, str, str]] = []
    for number, payload in enumerate(payloads, start=start):
        path = os.path.join(codes_dir if not args.no_png else args.out,
                            f"{number:02d}.png")
        render_png(build_matrix(payload, number, version, ecc, clear), path,
                   args.module_px, args.quiet)
        print(f"  {number:2}. {payload}")
        current.append((number, payload, path))
        if len(current) == per_page:
            pages.append(current)
            current = []
    if current:
        pages.append(current)

    # --- PDF ----------------------------------------------------------------
    pdf_path = os.path.join(args.out, f"qr_sheets_{args.page}.pdf")
    c = canvas.Canvas(pdf_path, pagesize=PAGE_SIZES[args.page])
    c.setLineWidth(args.border_mm * mm)
    for page in pages:
        for idx, (_number, _payload, path) in enumerate(page):
            x, y, side = cell_box(layout, idx)
            px_mm = x * mm
            py_mm = (page_mm[1] - y - side) * mm
            c.drawImage(path, px_mm, py_mm, width=side * mm, height=side * mm)
            if args.border_mm:
                c.rect(px_mm, py_mm, side * mm, side * mm, stroke=1, fill=0)
        c.showPage()
    c.save()
    print(f"pdf          : {pdf_path}")

    # --- previews -----------------------------------------------------------
    if not args.no_preview:
        k = 72 / 25.4
        pw, ph = int(page_mm[0] * k), int(page_mm[1] * k)
        for pi, page in enumerate(pages, start=1):
            pv = Image.new("L", (pw, ph), 255)
            draw = ImageDraw.Draw(pv)
            for idx, (_number, _payload, path) in enumerate(page):
                x, y, side = cell_box(layout, idx)
                s = max(1, int(round(side * k)))
                pv.paste(Image.open(path).resize((s, s), Image.Resampling.NEAREST),
                         (int(round(x * k)), int(round(y * k))))
                if args.border_mm:
                    draw.rectangle([x * k, y * k, x * k + s - 1, y * k + s - 1], outline=0)
            pv.save(os.path.join(preview_dir, f"page-{pi}.png"))
        print(f"preview      : {preview_dir}{os.sep}page-1..{len(pages)}.png")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
