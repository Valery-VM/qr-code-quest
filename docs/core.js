/* ==========================================================================
 * core.js — the pure part of the generator, shared by the web page and tests
 * --------------------------------------------------------------------------
 * These are the exact algorithms of qr_page.py, ported to JavaScript. Keep the
 * two files in step: the constants (glyphs, quiet zone, the safe blank-centre
 * limit) and the geometry must produce the same numbers.
 *
 * No DOM is touched here, so the same file runs in the browser (as
 * `window.QuestCore`) and in Node (via require) for the cross-check against
 * the Python reference.
 * ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./vendor/qrcode-generator.js'));
  } else {
    root.QuestCore = factory(root.qrcode);
  }
})(typeof self !== 'undefined' ? self : this, function (qrcode) {
  'use strict';

  // Cyrillic phrases must go in as UTF-8 bytes, exactly like qr_page.py does.
  qrcode.stringToBytes = qrcode.stringToBytesFuncs['UTF-8'];

  var DEFAULTS = {
    quiet: 4,          // quiet zone, in modules
    cols: 2,
    rows: 4,
    margin_mm: 5.0,
    border_mm: 0.25,   // cut frame width
    padding: 1,        // blank modules around the number
    dpi: 300,
    min_gap_mm: 4.0,   // smallest gap the auto-fit will leave between codes
    start: 1,
    page: 'a4',
    ecc: 'H',          // error correction; the blank centre needs H
    allowLargeCentre: false
  };

  var PAGE_SIZES_MM = {
    a4: [210.0, 297.0],
    a5: [148.0, 210.0],
    letter: [215.9, 279.4]
  };

  // The largest blank centre the codes were measured to survive (same value and
  // reasoning as MAX_CLEARED in qr_page.py).
  var MAX_CLEARED = 0.20;

  // Alignment-pattern positions, per version (identical to PATTERN_POSITION_TABLE
  // in qrcode.util, which qr_page.py imports).
  var PATTERN_POSITION_TABLE = [
    [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34],
    [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50],
    [6, 30, 54], [6, 32, 58], [6, 34, 62], [6, 26, 46, 66],
    [6, 26, 48, 70], [6, 26, 50, 74], [6, 30, 54, 78], [6, 30, 56, 82],
    [6, 30, 58, 86], [6, 34, 62, 90], [6, 28, 50, 72, 94],
    [6, 26, 50, 74, 98], [6, 30, 54, 78, 102], [6, 28, 54, 80, 106],
    [6, 32, 58, 84, 110], [6, 30, 58, 86, 114], [6, 34, 62, 90, 118],
    [6, 26, 50, 74, 98, 122], [6, 30, 54, 78, 102, 126],
    [6, 26, 52, 78, 104, 130], [6, 30, 56, 82, 108, 134],
    [6, 34, 60, 86, 112, 138], [6, 30, 58, 86, 114, 142],
    [6, 34, 62, 90, 118, 146], [6, 30, 54, 78, 102, 126, 150],
    [6, 24, 50, 76, 102, 128, 154], [6, 28, 54, 80, 106, 132, 158],
    [6, 32, 58, 84, 110, 136, 162], [6, 26, 54, 82, 110, 138, 166],
    [6, 30, 58, 86, 114, 142, 170]
  ];

  // 5x7 bitmap font for the digits of the ordinal number (same as qr_page.py).
  var GLYPHS = {
    '0': ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
    '1': ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'],
    '2': ['.####', '#...#', '....#', '...#.', '..#..', '.#...', '#####'],
    '3': ['####.', '....#', '....#', '.###.', '....#', '....#', '####.'],
    '4': ['#...#', '#...#', '#...#', '#####', '....#', '....#', '....#'],
    '5': ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
    '6': ['..##.', '.#...', '#....', '####.', '#...#', '#...#', '.###.'],
    '7': ['#####', '....#', '...#.', '..#..', '.#...', '.#...', '.#...'],
    '8': ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
    '9': ['.###.', '#...#', '#...#', '.####', '....#', '...#.', '.##..']
  };
  var GLYPH_H = 7;
  var GLYPH_W = 5;
  var GLYPH_GAP = 1;

  function modulesOf(version) { return 17 + 4 * version; }

  function utf8Len(s) {
    var n = 0, i, c;
    for (i = 0; i < s.length; i++) {
      c = s.charCodeAt(i);
      if (c < 0x80) n += 1;
      else if (c < 0x800) n += 2;
      else if (c < 0xd800 || c >= 0xe000) n += 3;
      else { n += 4; i++; }
    }
    return n;
  }

  function headerCase(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  /* Modules occupied by QR function patterns — they must never be cleared. */
  function reservedModules(version) {
    var n = modulesOf(version);
    var res = [];
    var r, c, i, j, dr, dc, k, pos;
    for (r = 0; r < n; r++) { res.push(new Uint8Array(n)); }

    for (r = 0; r < 9; r++) {
      for (c = 0; c < 9; c++) {
        res[r][c] = 1;
        res[r][n - 1 - c] = 1;
        res[n - 1 - r][c] = 1;
      }
    }
    for (i = 0; i < n; i++) { res[6][i] = 1; res[i][6] = 1; }

    pos = PATTERN_POSITION_TABLE[version - 1];
    for (i = 0; i < pos.length; i++) {
      for (j = 0; j < pos.length; j++) {
        r = pos[i]; c = pos[j];
        if ((r <= 8 && c <= 8) || (r <= 8 && c >= n - 9) ||
            (r >= n - 9 && c <= 8)) continue;
        for (dr = -2; dr <= 2; dr++) {
          for (dc = -2; dc <= 2; dc++) {
            if (r + dr >= 0 && r + dr < n && c + dc >= 0 && c + dc < n) {
              res[r + dr][c + dc] = 1;
            }
          }
        }
      }
    }

    res[4 * version + 9][8] = 1;
    if (version >= 7) {
      for (i = 0; i < 6; i++) {
        for (j = 0; j < 3; j++) {
          res[i][n - 11 + j] = 1;
          res[n - 11 + j][i] = 1;
        }
      }
    }
    return res;
  }

  function maxClearSquare(version) {
    var n = modulesOf(version);
    var res = reservedModules(version);
    var c = (n - 1) >> 1;
    var size, lo, hi, r, cc, blocked;
    for (size = n; size >= 1; size -= 2) {
      lo = c - (size >> 1);
      hi = lo + size - 1;
      blocked = false;
      for (r = lo; r <= hi && !blocked; r++) {
        for (cc = lo; cc <= hi; cc++) {
          if (res[r][cc]) { blocked = true; break; }
        }
      }
      if (!blocked) return size;
    }
    return 0;
  }

  function glyphRows(number) {
    var parts = String(number).split('').map(function (ch) { return GLYPHS[ch]; });
    var rows = [];
    for (var r = 0; r < GLYPH_H; r++) {
      rows.push(parts.map(function (p) { return p[r]; }).join('.'));
    }
    return rows;
  }

  function neededClear(number, padding) {
    var rows = glyphRows(number);
    return Math.max(rows.length, rows[0].length) + 2 * padding;
  }

  function fits(payload, version, eccChar) {
    try {
      var qr = qrcode(version, eccChar);
      qr.addData(payload);
      qr.make();
      return true;
    } catch (e) {
      return false;
    }
  }

  function chooseVersion(payloads, eccChar, clear) {
    for (var v = 1; v <= 40; v++) {
      if (maxClearSquare(v) < clear) continue;
      var ok = true;
      for (var i = 0; i < payloads.length; i++) {
        if (!fits(payloads[i], v, eccChar)) { ok = false; break; }
      }
      if (ok) return v;
    }
    throw new Error('no QR version fits these phrases');
  }

  /* QR matrix with a blank centre and the ordinal number drawn inside it. */
  function buildMatrix(payload, number, version, eccChar, clear) {
    var qr = qrcode(version, eccChar);
    qr.addData(payload);
    qr.make();
    var n = qr.getModuleCount();
    var dark = [];
    var r, c;
    for (r = 0; r < n; r++) {
      dark.push(new Array(n));
      for (c = 0; c < n; c++) dark[r][c] = qr.isDark(r, c);
    }

    var centre = n >> 1;
    var lo = centre - (clear >> 1);
    var hi = lo + clear - 1;
    for (r = lo; r <= hi; r++) {
      for (c = lo; c <= hi; c++) dark[r][c] = false;
    }

    var glyph = glyphRows(number);
    var gh = glyph.length, gw = glyph[0].length;
    var oy = lo + ((clear - gh) >> 1);
    var ox = lo + ((clear - gw) >> 1);
    for (var dy = 0; dy < gh; dy++) {
      for (var dx = 0; dx < gw; dx++) {
        if (glyph[dy].charAt(dx) === '#') dark[oy + dy][ox + dx] = true;
      }
    }
    return { n: n, dark: dark };
  }

  /* Expected bitmap of the blank centre — mirrors centre_mask() in verify.py. */
  function centreMask(number, clear) {
    var glyph = glyphRows(number);
    var gh = glyph.length, gw = glyph[0].length;
    var oy = (clear - gh) >> 1;
    var ox = (clear - gw) >> 1;
    var mask = [];
    for (var i = 0; i < clear; i++) mask.push(new Array(clear).fill(false));
    for (var dy = 0; dy < gh; dy++) {
      for (var dx = 0; dx < gw; dx++) {
        if (glyph[dy].charAt(dx) === '#') mask[oy + dy][ox + dx] = true;
      }
    }
    return mask;
  }

  /* Same layout maths as compute_layout() in qr_page.py. */
  function computeLayout(side_mm, cols, rows, margin_mm, page_mm) {
    var avail_w = page_mm[0] - 2 * margin_mm;
    var avail_h = page_mm[1] - 2 * margin_mm;
    var gap_x = cols > 1 ? (avail_w - cols * side_mm) / (cols - 1) : 0;
    var gap_y = rows > 1 ? (avail_h - rows * side_mm) / (rows - 1) : 0;
    var gap = Math.min(gap_x, gap_y);
    var grid_w = cols * side_mm + (cols - 1) * gap;
    var grid_h = rows * side_mm + (rows - 1) * gap;
    return {
      left: (page_mm[0] - grid_w) / 2,
      top: (page_mm[1] - grid_h) / 2,
      gap_x: gap, gap_y: gap, side: side_mm, cols: cols, rows: rows,
      free_w: gap_x, free_h: gap_y
    };
  }

  function cellBox(layout, index) {
    var col = index % layout.cols;
    var row = Math.floor(index / layout.cols);
    var x = layout.left + col * (layout.side + layout.gap_x);
    var y = layout.top + row * (layout.side + layout.gap_y);
    return { x: x, y: y, side: layout.side };
  }

  /* Largest module size (whole pixels) that still fits the grid on the page. */
  function autoModulePx(version, quiet, cols, rows, margin_mm, page_mm, dpi,
                        min_gap_mm) {
    var total = modulesOf(version) + 2 * quiet;
    var avail_w = page_mm[0] - 2 * margin_mm;
    var avail_h = page_mm[1] - 2 * margin_mm;
    var max_w = cols > 1 ? (avail_w - (cols - 1) * min_gap_mm) / cols : avail_w;
    var max_h = rows > 1 ? (avail_h - (rows - 1) * min_gap_mm) / rows : avail_h;
    var max_side = Math.min(max_w, max_h);
    var module_px = Math.max(4, Math.floor(max_side / total * dpi / 25.4));
    var side_mm = total * module_px / dpi * 25.4;
    return { module_px: module_px, side_mm: side_mm, total_modules: total };
  }

  /* Turn a raw phrase list into everything the renderer needs, or an error. */
  function planBuild(phrases, options) {
    var o = Object.assign({}, DEFAULTS, options || {});
    if (!phrases || !phrases.length) {
      return { ok: false, code: 'no-phrases' };
    }
    if (!(o.start >= 1)) return { ok: false, code: 'bad-start' };

    var payloads = phrases.map(headerCase);
    var start = o.start | 0;
    var n = payloads.length;

    var needed = 0;
    for (var num = start; num < start + n; num++) {
      needed = Math.max(needed, neededClear(num, o.padding));
    }

    var version;
    try {
      version = chooseVersion(payloads, o.ecc, needed);
    } catch (e) {
      return { ok: false, code: 'no-version', needed: needed };
    }
    if (needed > maxClearSquare(version)) {
      return { ok: false, code: 'no-centre', version: version, needed: needed };
    }

    var modules = modulesOf(version);
    var cleared = needed * needed / (modules * modules);
    if (cleared > MAX_CLEARED && !o.allowLargeCentre) {
      return { ok: false, code: 'large-centre', cleared: cleared,
               max: MAX_CLEARED, version: version, clear: needed };
    }

    var page_mm = PAGE_SIZES_MM[o.page];
    if (!page_mm) return { ok: false, code: 'bad-page' };

    var fit = autoModulePx(version, o.quiet, o.cols, o.rows, o.margin_mm,
                           page_mm, o.dpi, o.min_gap_mm);
    var layout = computeLayout(fit.side_mm, o.cols, o.rows, o.margin_mm, page_mm);
    if (layout.free_w < 0 || layout.free_h < 0) {
      return { ok: false, code: 'no-fit', side_mm: fit.side_mm };
    }

    var per_page = o.cols * o.rows;
    var pages = [];
    var current = [];
    for (var i = 0; i < n; i++) {
      current.push({ number: start + i, payload: payloads[i] });
      if (current.length === per_page) { pages.push(current); current = []; }
    }
    if (current.length) pages.push(current);

    return {
      ok: true,
      payloads: payloads,
      numbers: { first: start, last: start + n - 1 },
      version: version,
      modules: modules,
      clear: needed,
      cleared: cleared,
      large_centre: cleared > MAX_CLEARED,
      ecc: o.ecc,
      quiet: o.quiet,
      dpi: o.dpi,
      module_px: fit.module_px,
      side_mm: fit.side_mm,
      total_modules: fit.total_modules,
      page: o.page,
      page_mm: page_mm,
      cols: o.cols,
      rows: o.rows,
      margin_mm: o.margin_mm,
      border_mm: o.border_mm,
      padding: o.padding,
      per_page: per_page,
      pages: pages,
      layout: layout,
      count: n
    };
  }

  return {
    DEFAULTS: DEFAULTS,
    PAGE_SIZES_MM: PAGE_SIZES_MM,
    MAX_CLEARED: MAX_CLEARED,
    PATTERN_POSITION_TABLE: PATTERN_POSITION_TABLE,
    GLYPHS: GLYPHS,
    utf8Len: utf8Len,
    headerCase: headerCase,
    modulesOf: modulesOf,
    reservedModules: reservedModules,
    maxClearSquare: maxClearSquare,
    glyphRows: glyphRows,
    neededClear: neededClear,
    fits: fits,
    chooseVersion: chooseVersion,
    buildMatrix: buildMatrix,
    centreMask: centreMask,
    computeLayout: computeLayout,
    cellBox: cellBox,
    autoModulePx: autoModulePx,
    planBuild: planBuild
  };
});
