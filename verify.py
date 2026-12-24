# -*- coding: utf-8 -*-
"""
verify.py — end-to-end check of a generated sheet
=================================================

Takes the *finished PDF*, renders it back to a bitmap, cuts every cell out of
the sheet and checks two things:

1. the code still decodes to the phrase it was built from (OpenCV QR detector);
2. the ordinal number printed in the blank centre is really the expected one
   (the centre is downsampled back to modules and compared with the bitmap font).

If both hold for every cell, the sheet is safe to print and cut.

    pip install -r requirements-dev.txt
    python verify.py
    python verify.py --pdf out/qr_sheets_a4.pdf --render-dpi 150
"""

from __future__ import annotations

import argparse
import sys

import numpy as np
import pypdfium2 as pdfium
from reportlab.lib.units import mm

try:                      # zxing-cpp is the more reliable QR decoder
    import zxingcpp
except ImportError:       # pragma: no cover
    zxingcpp = None

try:                      # OpenCV is only a fallback
    import cv2
except ImportError:       # pragma: no cover
    cv2 = None

if zxingcpp is None and cv2 is None:
    raise SystemExit("no QR decoder available — pip install -r requirements-dev.txt")

from qr_page import (
    DEFAULTS,
    ECC_LEVELS,
    PAGE_SIZES,
    cell_box,
    choose_version,
    compute_layout,
    default_phrases_file,
    glyph_rows,
    load_phrases,
    max_clear_square,
    needed_clear,
)


def centre_mask(number: int, clear: int) -> np.ndarray:
    """Expected bitmap of the blank centre, exactly as qr_page draws it."""
    glyph = glyph_rows(number)
    gh, gw = len(glyph), len(glyph[0])
    oy = (clear - gh) // 2
    ox = (clear - gw) // 2
    mask = np.zeros((clear, clear), dtype=bool)
    for dy, line in enumerate(glyph):
        for dx, ch in enumerate(line):
            if ch == "#":
                mask[oy + dy, ox + dx] = True
    return mask


def decode_cell(detector, cell: np.ndarray) -> str:
    """Read the phrase out of one cell image.

    zxing-cpp is used when available: OpenCV's detector occasionally returns
    nothing for a perfectly valid code, so a failed attempt there means little.
    """
    if zxingcpp is not None:
        for result in zxingcpp.read_barcodes(cell):
            if result.valid and result.text:
                return result.text
        return ""
    attempts = [                                # pragma: no cover - fallback path
        cell,
        cv2.resize(cell, None, fx=2, fy=2, interpolation=cv2.INTER_NEAREST),
        cv2.threshold(cell, 128, 255, cv2.THRESH_BINARY)[1],
    ]
    for candidate in attempts:
        decoded, _pts, _ = detector.detectAndDecode(candidate)
        if decoded:
            return decoded
    return ""


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Check a generated sheet by decoding it.")
    p.add_argument("--pdf", default=None, help="PDF to check (default out/qr_sheets_<page>.pdf)")
    p.add_argument("--phrases", help="the same phrase file that was used to build the PDF")
    p.add_argument("--start", type=int, default=1,
                   help="ordinal number of the first code (must match the build)")
    p.add_argument("--page", default="a4", choices=sorted(PAGE_SIZES))
    p.add_argument("--cols", type=int, default=DEFAULTS["cols"])
    p.add_argument("--rows", type=int, default=DEFAULTS["rows"])
    p.add_argument("--margin-mm", type=float, default=DEFAULTS["margin_mm"])
    p.add_argument("--module-px", type=int, default=DEFAULTS["module_px"])
    p.add_argument("--dpi", type=int, default=DEFAULTS["dpi"])
    p.add_argument("--quiet", type=int, default=DEFAULTS["quiet"])
    p.add_argument("--padding", type=int, default=DEFAULTS["padding"])
    p.add_argument("--ecc", default="h", choices=sorted(ECC_LEVELS))
    p.add_argument("--render-dpi", type=int, default=200,
                   help="resolution used to render the PDF back (print-like conditions)")
    args = p.parse_args(argv)

    phrases = load_phrases(args.phrases or default_phrases_file())
    payloads = [t[:1].upper() + t[1:] for t in phrases]
    pdf_path = args.pdf or f"out/qr_sheets_{args.page}.pdf"

    needed = max(needed_clear(n, args.padding)
                 for n in range(args.start, args.start + len(payloads)))
    version = choose_version(payloads, ECC_LEVELS[args.ecc], needed)
    if needed > max_clear_square(version):
        print("centre larger than the free area — the sheet cannot be valid", file=sys.stderr)
        return 2
    clear = needed
    modules = 17 + 4 * version

    side_px = (modules + 2 * args.quiet) * args.module_px
    side_mm = side_px / args.dpi * 25.4
    page_mm = tuple(v / mm for v in PAGE_SIZES[args.page])
    layout = compute_layout(side_mm, args.cols, args.rows, args.margin_mm, page_mm)

    doc = pdfium.PdfDocument(pdf_path)
    scale = args.render_dpi / 72
    k = args.render_dpi / 25.4
    per_page = args.cols * args.rows
    detector = cv2.QRCodeDetector() if cv2 is not None else None

    print(f"file         : {pdf_path}")
    print(f"phrases      : {len(payloads)}")
    print(f"expected     : version {version} ({modules}x{modules}), centre {clear}x{clear}")
    print(f"sheet        : {args.page.upper()}, {args.cols}x{args.rows} = {per_page} codes, "
          f"rendered at {args.render_dpi} dpi")
    print(f"decoder      : {'zxing-cpp' if zxingcpp is not None else 'opencv'}")
    print()

    plain_ok = centre_ok = 0
    problems: list[str] = []
    for pi in range(len(doc)):
        bitmap = doc[pi].render(scale=scale)
        gray = np.asarray(bitmap.to_pil().convert("L"))
        page_plain = page_centre = 0
        for idx in range(per_page):
            number = args.start + pi * per_page + idx
            if number > args.start + len(payloads) - 1:
                break
            x, y, side = cell_box(layout, idx)
            x0, y0 = int(round(x * k)), int(round(y * k))
            s = int(round(side * k))
            cell = gray[y0:y0 + s, x0:x0 + s]

            decoded = decode_cell(detector, cell)
            ok_text = decoded == payloads[number - args.start]
            plain_ok += ok_text
            page_plain += ok_text

            # read the blank centre back: one sample per module, taken at the
            # centre of that module, so the result does not depend on how many
            # pixels happen to fall on a module at this render scale
            ppm = s / (modules + 2 * args.quiet)
            lo_module = args.quiet + modules // 2 - clear // 2
            obs = np.zeros((clear, clear), dtype=bool)
            for i in range(clear):
                for j in range(clear):
                    y_px = min(s - 1, int(round((lo_module + i + 0.5) * ppm)))
                    x_px = min(s - 1, int(round((lo_module + j + 0.5) * ppm)))
                    obs[i, j] = cell[y_px, x_px] < 128
            ok_centre = bool((obs == centre_mask(number, clear)).all())
            centre_ok += ok_centre
            page_centre += ok_centre

            if not (ok_text and ok_centre):
                why = []
                if not ok_text:
                    why.append(f"decoded {decoded!r}")
                if not ok_centre:
                    why.append("centre mismatch")
                problems.append(f"#{number}: " + ", ".join(why))

        print(f"  page {pi + 1}: decoded {page_plain}/{min(per_page, len(payloads) - pi * per_page)}"
              f", centre {page_centre}/{min(per_page, len(payloads) - pi * per_page)}")

    total = len(payloads)
    print()
    print(f"TOTAL: decoded {plain_ok}/{total}, centre {centre_ok}/{total}")
    for line in problems:
        print("  !", line)
    return 0 if plain_ok == centre_ok == total else 1


if __name__ == "__main__":
    raise SystemExit(main())
