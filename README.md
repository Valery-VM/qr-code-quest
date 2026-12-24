# qr-code-quest

Print-ready QR sheets for a home treasure hunt: every code hides a place or an
item, and the **ordinal number is printed in a blank centre of the code**.

![Example sheet](examples/page-1.png)

## The idea

A QR treasure hunt is a game of hot-and-cold without written notes: the clues
themselves are QR codes, stuck in the places the hunt passes through.

1. **You pick the places.** One short phrase each — *pillow*, *chair*, *the box
   on top of the wardrobe* — one phrase per line in `phrases.txt`.
2. **The generator makes the codes.** The list turns into a set of QR codes, and
   the number of each one is printed in its centre: 1, 2, 3 … to the end of the
   list.
3. **You hide them.** Print the sheets, cut the codes apart along the frames and
   put each code in its place; on self-adhesive A4 paper they simply become
   stickers. And in every place a code names, hide a small prize as well.
4. **The player follows the numbers.** They start at code #1, scan it with a
   phone camera (no app and no internet needed) and read the word. The word names
   an item or a place: the player goes there, looks around, finds the next code —
   and, tucked away a little better, the prize that belongs to that place. Then
   the next code, and so on.

There is no single treasure waiting at the end of the chain: **every place a code
points to has something in it.** The two halves of the game are deliberately
different in difficulty:

- **the codes are easy to spot** — they are meant to be seen while you walk
  around and look about;
- **the prize is a little harder to find** — it is hidden properly in the very
  place the code names, and finding it is what confirms the phrase was read
  correctly: if the place is empty, either the code is talking about something
  else or the place was misread.

You can also slip **dud codes** into the list: a phrase that is itself a joke
("Oops, no luck this time"). Such a code is printed, cut and stuck on like any
other, but no prize lies behind it — the player scans the sticker and gets the
brush-off. A couple of duds keep the tension up and stop the route turning into a
mechanical prize collection.

The number in the centre is what makes the hunt manageable rather than a pile of
random codes:

- **it sets the order** — the clues can be hidden in any order you like, and the
  player still walks one clear path from the first to the last;
- **it shows what has been found** — the host sees which clues are already gone
  and which are still out there, without keeping a separate list;
- **it catches mistakes** — a clue found out of turn gives itself away at once,
  and a code that has been moved can be put back where it belongs.

Everything is generated locally with the [`qrcode`](https://pypi.org/project/qrcode/)
library: no third-party QR service is involved, so your phrases never leave your
computer.

## Features

- the number is printed **inside** the code, in a blank square — no second
  printing pass, no separate number labels, nothing to line up by hand;
- all codes on a sheet are identical in size: the smallest QR version that fits
  the longest phrase is chosen once and reused everywhere;
- the blank centre is validated against the QR function patterns (finders,
  timing, alignment, format and version info) for every version, so the code
  keeps scanning;
- error correction level **H** (recovers up to ~30% of the data) is what makes
  the blank centre possible — on the default layout the centre is ~12–15% of the
  code;
- a thin frame is drawn exactly on the code border, so cutting along it keeps the
  whole quiet zone intact — print on self-adhesive A4 paper and the sheet turns
  into stickers;
- multi-page A4 PDF, plus individual code images and page previews;
- `verify.py` renders the finished PDF back to a bitmap and decodes every code —
  you know the print will scan before you waste paper.

## Quick start

Python 3.10 or newer.

```powershell
pip install -r requirements.txt
copy phrases.example.txt phrases.txt      # then edit it: one phrase per line
python qr_page.py
```

Result:

```
out/qr_sheets_a4.pdf      ready to print
out/preview/page-1.png    preview images (72 dpi)
out/codes/01.png ...      individual codes (810 x 810 px)
```

## Printing

- A4, scale **100 %** — not "fit to page";
- black & white, best quality;
- **self-adhesive A4 paper** turns the sheet into stickers: cut along the frames,
  peel the backing off each one and stick it where it belongs; plain paper works
  just as well if you would rather place the cards instead of sticking them on;
- print one test sheet first and scan it with the phone you will really use.

## Bigger codes, or more per sheet

The code size is
`(modules + 2 x quiet) x module-px / dpi x 25.4 mm`. With the bundled example
phrases the code is QR version 4 (33 x 33 modules), so at the default
18 px/module @ 300 dpi every code is 62.5 mm. These are the largest layouts that
still fit on one A4 sheet (same example phrases):

| codes per sheet | command | code size |
|---|---|---|
| 8 (default) | `python qr_page.py --module-px 20` | 69.4 mm (1.69 mm/module) |
| 9 | `python qr_page.py --cols 3 --rows 3` | 62.5 mm |
| 12 | `python qr_page.py --cols 3 --rows 4 --module-px 16` | 55.5 mm |
| 16 | `python qr_page.py --cols 4 --rows 4 --module-px 14` | 48.6 mm |
| 6 (largest) | `python qr_page.py --cols 2 --rows 3 --module-px 27` | 93.7 mm (2.29 mm/module) |

Keep at least ~1 mm per module if the codes should be readable from arm's length;
the defaults give 1.52 mm. Longer phrases raise the QR version, so the same
`--module-px` yields slightly larger codes — the layout and the page count are
recalculated automatically.

## How it works

1. read the phrase file and capitalise the first letter of every line;
2. pick the smallest QR version that fits the longest phrase with ECC **H**, and
   the smallest blank centre that fits the ordinal number (5x7 bitmap digits,
   one or two digits). The centre is checked to never overlap a function pattern;
3. draw the blank centre and the number straight into the module matrix;
4. lay the codes out with equal gaps, draw the cut frames, write the PDF;
5. `verify.py` renders that very PDF at 200 dpi, cuts every cell out and decodes
   it with zxing-cpp, and additionally compares the printed number with the
   expected glyph bitmap.

## Verification

```powershell
pip install -r requirements-dev.txt
python verify.py                      # checks out/qr_sheets_a4.pdf
python verify.py --render-dpi 150     # the same at a lower resolution
```

Output with the bundled phrases:

```
decoder      : zxing-cpp
  page 1: decoded 8/8, centre 8/8
  page 2: decoded 4/4, centre 4/4
TOTAL: decoded 12/12, centre 12/12
```

`zxing-cpp` is the primary decoder; OpenCV is used as a fallback if zxing-cpp is
not installed (it is available in `requirements-dev.txt` as an optional extra).
The script exits with a non-zero code if anything fails to decode.

## Try it in the browser (no Python)

The same generator also runs entirely in the browser — nothing to install and
nothing is uploaded:

**<https://valery-vm.github.io/qr-code-quest/>**

Type the phrases (comma- or line-separated), set the first number, and press
*Create*. The page shows the layout it picked (QR version, blank centre, code
size, page count), renders the sheet previews, and decodes every code back with
jsQR as a self-check. It gives you the **PDF**, the individual **PNGs** (as a ZIP)
and a **Print** button.

Saving: in Chrome or Edge you can pick a folder with the File System Access API
and the PDF, `codes/*.png` and `preview/*.png` are written straight into it; in
other browsers the same files arrive as downloads instead. The centre checks
(finder/timing/alignment overlap, the safe size limit) are the same as in
`qr_page.py`, and the built-in check reads the codes back module by module — so
the page and the CLI produce interchangeable packs. If you prefer a
command-line proof, feed the downloaded PDF to `verify.py`, passing the
`--module-px` and `--start` values the page reported.

The page is the static files in `docs/` (GitHub Pages serves `main:/docs/`), with
the QR builder, PDF writer, decoder and ZIP packer vendored locally so it also
works offline.

## Command line

| option | default | meaning |
|---|---|---|
| `--phrases FILE` | `phrases.txt`, else `phrases.example.txt` | one phrase per line |
| `--out DIR` | `out` | output directory |
| `--start N` | `1` | ordinal number of the first code, to continue an existing set |
| `--page` | `a4` | sheet size: `a4`, `a5`, `letter` |
| `--cols`, `--rows` | `2`, `4` | grid on the sheet |
| `--module-px` | `18` | pixels per module — this is what sets the print size |
| `--dpi` | `300` | resolution of the embedded code images |
| `--quiet` | `4` | quiet zone, in modules |
| `--margin-mm` | `5.0` | sheet margins |
| `--border-mm` | `0.25` | cut frame width, `0` disables the frame |
| `--ecc` | `h` | error correction level; the blank centre needs `h` |
| `--padding` | `1` | blank modules around the number |
| `--no-png`, `--no-preview` | — | skip individual codes / preview images |
| `--allow-large-centre` | off | build even if the blank centre is riskily large; check the result with `verify.py` |

## How to change or rebuild

Everything is driven by the phrase list and a few options.

| What you want | How |
|---|---|
| different places | edit `phrases.txt`, one phrase per line — numbering follows the line order and is recalculated on every run |
| more codes per sheet | `--cols` / `--rows` (e.g. `--cols 3 --rows 4` gives 12; the codes get smaller) |
| bigger codes | raise `--module-px` (18 px at 300 dpi = 1.52 mm per module); if they no longer fit, extra sheets are added |
| another paper size | `--page a4`, `a5` or `letter` |
| no cut frame | `--border-mm 0` |
| rebuild | `python qr_page.py` — the PDF, the previews and the individual codes are all rewritten |
| check the result | `python verify.py` |
| the description document | `python make_doc.py --lang ru` or `--lang en` |

Three things worth knowing:

- **A phrase is just a phrase.** Nothing is interpreted: if the line says
  `pillow`, the phone shows `pillow`. The generator only capitalises the first
  letter of each line.
- **Keep the list under 100 items.** Up to 99 the number is two digits and the
  blank centre stays 13 × 13 modules (about 12–16% of the code), comfortably
  inside what error correction H absorbs. From 100 items the number becomes
  three digits and the centre would have to grow to 19 × 19 (about 26%), at which
  point the codes stop scanning — so the generator refuses to build such a pack
  rather than silently producing codes that do not read. `--allow-large-centre`
  overrides the refusal for experiments; check the result with `verify.py` before
  printing.
- **Want a different look?** The digits are a 5 × 7 bitmap font — `GLYPHS` at the
  top of `qr_page.py` — and `--padding` sets the blank margin around the number.

## Repository layout

```
qr_page.py            generator (library + CLI)
verify.py             check a finished PDF by decoding it
make_doc.py           optional: build a Russian project description (.docx)
phrases.example.txt   demo phrase list
examples/             images used in this README
docs/                 the browser-only generator (GitHub Pages)
```

## Optional: a written description

```powershell
python make_doc.py --phrases phrases.txt --out project-description.docx
python make_doc.py --lang en --out project-description-en.docx
```

Produces a ready-made document — the idea, the task, how it was solved, the item
table, and how to run the game — with the real numbers taken from the generator,
so they cannot drift from actual output. Two languages are available: `--lang ru`
(the default) and `--lang en`.

## License

MIT — see [LICENSE](LICENSE).

Русская версия: [README.ru.md](README.ru.md)
