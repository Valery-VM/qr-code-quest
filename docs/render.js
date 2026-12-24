/* ==========================================================================
 * render.js — drawing, PDF, PNG, ZIP and the self-check
 * --------------------------------------------------------------------------
 * Browser only: uses <canvas>, and the vendored PDFLib / jsQR / fflate loaded
 * before this file. The algorithms of qr_page.py live in core.js.
 * ========================================================================== */
(function (root) {
  'use strict';

  var core = root.QuestCore;

  var MM_TO_PT = 72 / 25.4;
  var PREVIEW_DPI = 72;

  /* One code, drawn at its print resolution. */
  function codeCanvas(plan, item) {
    var m = core.buildMatrix(item.payload, item.number, plan.version,
                             plan.ecc, plan.clear);
    var total = m.n + 2 * plan.quiet;
    var px = total * plan.module_px;
    var canvas = document.createElement('canvas');
    canvas.width = px;
    canvas.height = px;
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, px, px);
    ctx.fillStyle = '#000';
    for (var r = 0; r < m.n; r++) {
      for (var c = 0; c < m.n; c++) {
        if (m.dark[r][c]) {
          ctx.fillRect((plan.quiet + c) * plan.module_px,
                       (plan.quiet + r) * plan.module_px,
                       plan.module_px, plan.module_px);
        }
      }
    }
    return canvas;
  }

  /* A whole sheet, at preview resolution (like the preview images of the CLI). */
  function previewCanvas(plan, pageItems) {
    var k = PREVIEW_DPI / 25.4;
    var w = Math.round(plan.page_mm[0] * k);
    var h = Math.round(plan.page_mm[1] * k);
    var canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    for (var idx = 0; idx < pageItems.length; idx++) {
      var box = core.cellBox(plan.layout, idx);
      var s = Math.round(box.side * k);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(pageItems[idx].canvas,
                    Math.round(box.x * k), Math.round(box.y * k), s, s);
      if (plan.border_mm) {
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 1;
        ctx.strokeRect(Math.round(box.x * k) + 0.5, Math.round(box.y * k) + 0.5,
                       s - 1, s - 1);
      }
    }
    return canvas;
  }

  function canvasBytes(canvas) {
    return new Promise(function (resolve) {
      canvas.toBlob(function (blob) {
        blob.arrayBuffer().then(function (buf) { resolve(new Uint8Array(buf)); });
      }, 'image/png');
    });
  }

  /* Decode every code back, and read the blank centre back module by module —
     the same two checks verify.py performs on the printed PDF. */
  function selfCheck(plan, items) {
    var decoded = 0, centre = 0;
    var total = items.length;
    var ppm = plan.module_px;
    var lo = plan.quiet + plan.modules / 2 - plan.clear / 2;
    for (var i = 0; i < total; i++) {
      var canvas = items[i].canvas;
      var ctx = canvas.getContext('2d');
      var w = canvas.width, h = canvas.height;
      var img = ctx.getImageData(0, 0, w, h);

      if (root.jsQR) {
        var res = root.jsQR(img.data, w, h);
        if (res && res.data === items[i].payload) decoded++;
      }

      var want = core.centreMask(items[i].number, plan.clear);
      var ok = true;
      for (var r = 0; r < plan.clear && ok; r++) {
        for (var c = 0; c < plan.clear; c++) {
          var y = Math.min(h - 1, Math.round((lo + r + 0.5) * ppm));
          var x = Math.min(w - 1, Math.round((lo + c + 0.5) * ppm));
          var p = (y * w + x) * 4;
          var dark = img.data[p] < 128;
          if (dark !== want[r][c]) { ok = false; break; }
        }
      }
      if (ok) centre++;
    }
    return { decoded: decoded, centre: centre, total: total, hasDecoder: !!root.jsQR };
  }

  /* The printable PDF: A4 (or A5/Letter) pages, one raster per code, a cut
     frame per code — the same geometry as the reportlab one in qr_page.py. */
  function buildPdf(plan, items) {
    var PDFLib = root.PDFLib;
    return PDFLib.PDFDocument.create().then(function (doc) {
      var embeds = Promise.all(items.map(function (it) {
        return canvasBytes(it.canvas).then(function (b) { return doc.embedPng(b); });
      }));
      return embeds.then(function (images) {
        var page_w = plan.page_mm[0], page_h = plan.page_mm[1];
        for (var pi = 0; pi < plan.pages.length; pi++) {
          var page = doc.addPage([page_w * MM_TO_PT, page_h * MM_TO_PT]);
          for (var idx = 0; idx < plan.pages[pi].length; idx++) {
            var box = core.cellBox(plan.layout, idx);
            var x = box.x * MM_TO_PT;
            var y = (page_h - box.y - box.side) * MM_TO_PT;
            var side = box.side * MM_TO_PT;
            var image = images[pi * plan.per_page + idx];
            page.drawImage(image, { x: x, y: y, width: side, height: side });
            if (plan.border_mm) {
              page.drawRectangle({
                x: x, y: y, width: side, height: side,
                borderWidth: plan.border_mm * MM_TO_PT,
                borderColor: PDFLib.rgb(0, 0, 0)
              });
            }
          }
        }
        return doc.save();
      });
    });
  }

  function buildZip(plan, items, previews) {
    var fflate = root.fflate;
    var files = {};
    items.forEach(function (it) {
      files['codes/' + pad(it.number) + '.png'] = new Uint8Array(
        atob(dataUrl(it.canvas).split(',')[1]).split('')
          .map(function (ch) { return ch.charCodeAt(0); }));
    });
    previews.forEach(function (pv, i) {
      files['preview/page-' + (i + 1) + '.png'] = new Uint8Array(
        atob(dataUrl(pv).split(',')[1]).split('')
          .map(function (ch) { return ch.charCodeAt(0); }));
    });
    files['README.txt'] = new TextEncoder().encode(
      'QR quest sheet\r\n' +
      'Codes: ' + plan.count + ', numbers #' + plan.numbers.first +
      '..# ' + plan.numbers.last + '\r\n' +
      'QR version ' + plan.version + ' (' + plan.modules + 'x' + plan.modules +
      ' modules), blank centre ' + plan.clear + 'x' + plan.clear + '\r\n' +
      'Code size ' + plan.side_mm.toFixed(2) + ' mm, ' +
      plan.cols + 'x' + plan.rows + ' per sheet, ' + plan.pages.length +
      ' page(s)\r\n' +
      'Print the PDF at 100% on A4; codes/ holds them one by one.');
    return fflate.zipSync(files, { level: 6 });
  }

  function dataUrl(canvas) { return canvas.toDataURL('image/png'); }

  function pad(n) {
    var s = String(n);
    while (s.length < 2) s = '0' + s;
    return s;
  }

  root.QuestRender = {
    codeCanvas: codeCanvas,
    previewCanvas: previewCanvas,
    canvasBytes: canvasBytes,
    selfCheck: selfCheck,
    buildPdf: buildPdf,
    buildZip: buildZip,
    dataUrl: dataUrl,
    pad: pad,
    MM_TO_PT: MM_TO_PT
  };
})(typeof self !== 'undefined' ? self : this);
