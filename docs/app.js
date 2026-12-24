/* ==========================================================================
 * app.js — the page itself: form, language, generation, saving
 * ========================================================================== */
(function () {
  'use strict';

  var core = window.QuestCore;
  var render = window.QuestRender;

  var STRINGS = {
    ru: {
      title: 'QR-квест — генератор кодов',
      lead: 'Введите фразы (места или предметы), номер первой карточки и нажмите ' +
            '«Создать». Всё считается прямо в браузере: ничего не отправляется в сеть.',
      phrases_label: 'Фразы (через запятую или с новой строки)',
      phrases_ph: 'подушка, чашка, настольная лампа, плед, ваза',
      start_label: 'Стартовый номер',
      folder_label: 'Папка для файлов',
      pick: 'Выбрать папку…',
      pick_none: 'не выбрана — файлы скачаются в «Загрузки»',
      force_label: 'Собрать всё равно: пустой центр больше безопасного, коды могут ' +
                   'не читаться',
      build: 'Создать',
      result_title: 'Результат',
      save: 'Сохранить в папку',
      pdf: 'Скачать PDF',
      zip: 'Скачать PNG (ZIP)',
      print: 'Печать',
      privacy: 'Всё локально: фразы не покидают браузер.',
      row_version: 'Версия QR',
      row_centre: 'Пустой центр',
      row_size: 'Размер кода',
      row_sheet: 'Листы',
      row_numbers: 'Номера',
      row_files: 'Файлы',
      val_centre: '{c}×{c} модулей = {p} кода',
      val_size: '{mm} мм ({px} px/модуль, {dpi} dpi)',
      val_sheet: '{page}, {cols}×{rows} = {per} кодов, страниц: {pages}',
      val_numbers: '№{first} … №{last} (в центре каждого кода)',
      val_files: '{pdf}, codes/*.png, preview/page-*.png',
      check_ok: 'Самопроверка: {n} из {n} кодов прочитано, номера в центре совпали.',
      check_mixed: 'Самопроверка: прочитано {d} из {n}, номера совпали {c} из {n}. ' +
                   'jsQR иногда не читает корректный код — проверьте телефоном.',
      check_none: 'Декодер jsQR недоступен — проверьте коды телефоном.',
      check_large: 'Пустой центр {p} кода — больше безопасного лимита, поэтому ' +
                   '{d} из {n} кодов не читаются. Соберите с меньшим стартовым ' +
                   'номером (до 99 пунктов) — тогда всё читается.',
      saved_to: 'сохранено в папку',
      err_no_phrases: 'Не введено ни одной фразы.',
      err_bad_start: 'Стартовый номер должен быть 1 или больше.',
      err_no_version: 'Фразы слишком длинные: ни одна версия QR их не вмещает. ' +
                      'Сократите самую длинную фразу.',
      err_no_centre: 'Номер не влезает в свободный центр кода. Уменьшите стартовый ' +
                     'номер или укоротите список.',
      err_large_centre: 'Номер требует пустой центр {p} кода — это больше, чем ' +
                        'выдерживает коррекция H. Обычно так бывает, когда номера ' +
                        'доходят до трёх цифр (больше 99 пунктов). Поставьте галочку ' +
                        'ниже, чтобы собрать всё равно, но проверьте коды.',
      err_no_fit: 'Коды такого размера не помещаются на лист.',
      err_generic: 'Не удалось собрать: {msg}',
      working: 'Собираю…'
    },
    en: {
      title: 'QR quest — code generator',
      lead: 'Type the phrases (places or items), the number of the first card, and ' +
            'press "Create". Everything is computed in the browser: nothing is sent ' +
            'to the network.',
      phrases_label: 'Phrases (comma- or line-separated)',
      phrases_ph: 'pillow, cup, desk lamp, blanket, vase',
      start_label: 'First number',
      folder_label: 'Output folder',
      pick: 'Choose folder…',
      pick_none: 'not chosen — files will go to Downloads',
      force_label: 'Build anyway: the blank centre is larger than the safe limit, ' +
                   'codes may stop scanning',
      build: 'Create',
      result_title: 'Result',
      save: 'Save to folder',
      pdf: 'Download PDF',
      zip: 'Download PNG (ZIP)',
      print: 'Print',
      privacy: 'All local: the phrases never leave the browser.',
      row_version: 'QR version',
      row_centre: 'Blank centre',
      row_size: 'Code size',
      row_sheet: 'Sheets',
      row_numbers: 'Numbers',
      row_files: 'Files',
      val_centre: '{c}×{c} modules = {p} of the code',
      val_size: '{mm} mm ({px} px/module, {dpi} dpi)',
      val_sheet: '{page}, {cols}×{rows} = {per} codes, {pages} page(s)',
      val_numbers: '#{first} … #{last} (inside each code)',
      val_files: '{pdf}, codes/*.png, preview/page-*.png',
      check_ok: 'Self-check: {n} of {n} codes decoded, centre numbers match.',
      check_mixed: 'Self-check: decoded {d} of {n}, centres match {c} of {n}. ' +
                   'jsQR sometimes misses a valid code — check with a phone.',
      check_none: 'The jsQR decoder is unavailable — check the codes with a phone.',
      check_large: 'The blank centre is {p} of the code — beyond the safe limit, so ' +
                   '{d} of {n} codes do not scan. Rebuild with a lower first number ' +
                   '(up to 99 items) and every code will read.',
      saved_to: 'saved to',
      err_no_phrases: 'No phrases entered.',
      err_bad_start: 'The first number must be 1 or more.',
      err_no_version: 'The phrases are too long: no QR version holds them. Shorten ' +
                      'the longest phrase.',
      err_no_centre: 'The number does not fit the free centre. Lower the first ' +
                     'number or shorten the list.',
      err_large_centre: 'The number needs a blank centre of {p} of the code — more ' +
                        'than error correction H absorbs. This usually happens when ' +
                        'numbers reach three digits (over 99 items). Tick the box ' +
                        'below to build it anyway, but check the codes.',
      err_no_fit: 'Codes of this size do not fit the sheet.',
      err_generic: 'Could not build: {msg}',
      working: 'Building…'
    }
  };

  var SAMPLE = 'подушка, чашка, настольная лампа, плед, ваза, зонт, книга, ' +
               'гитара, портфель, ёлка';

  var lang = 'ru';
  try { lang = localStorage.getItem('quest_lang') || 'ru'; } catch (e) { /* ignore */ }
  if (lang !== 'ru' && lang !== 'en') lang = 'ru';

  var state = { plan: null, items: [], previews: [], pdf: null, zip: null,
                dir: null, dirName: '' };

  var $ = function (id) { return document.getElementById(id); };

  function t(key, vars) {
    var s = (STRINGS[lang] && STRINGS[lang][key]) || key;
    if (vars) {
      Object.keys(vars).forEach(function (k) {
        s = s.split('{' + k + '}').join(vars[k]);
      });
    }
    return s;
  }

  function applyLang() {
    document.documentElement.lang = lang;
    document.title = t('title');
    document.querySelectorAll('[data-i18n]').forEach(function (el) {
      el.textContent = t(el.getAttribute('data-i18n'));
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach(function (el) {
      el.placeholder = t(el.getAttribute('data-i18n-placeholder'));
    });
    $('lang-ru').classList.toggle('active', lang === 'ru');
    $('lang-en').classList.toggle('active', lang === 'en');
    $('lang-ru').setAttribute('aria-pressed', String(lang === 'ru'));
    $('lang-en').setAttribute('aria-pressed', String(lang === 'en'));
    if (!state.dir) $('folder-name').textContent = t('pick_none');
    if (state.plan) renderResult(state.plan, state.check);
  }

  function splitPhrases(raw) {
    return raw.split(/[\n,]+/).map(function (s) { return s.trim(); })
              .filter(function (s) { return s.length > 0; });
  }

  function showError(text) {
    var box = $('error');
    box.textContent = text;
    box.hidden = false;
  }

  function clearError() { $('error').hidden = true; $('error').textContent = ''; }

  function planErrorMessage(plan) {
    if (plan.code === 'large-centre') {
      return t('err_large_centre', { p: Math.round(plan.cleared * 100) + '%' });
    }
    var key = 'err_' + plan.code.replace(/-/g, '_');
    return STRINGS[lang][key] || t('err_generic', { msg: plan.code });
  }

  function build() {
    clearError();
    var phrases = splitPhrases($('phrases').value);
    var start = parseInt($('start').value, 10);
    if (!isFinite(start) || start < 1) {
      showError(t('err_bad_start'));
      $('force-wrap').hidden = true;
      $('result').hidden = true;
      return;
    }

    var plan;
    try {
      plan = core.planBuild(phrases, {
        start: start,
        allowLargeCentre: $('force').checked
      });
    } catch (err) {
      showError(t('err_generic', { msg: err && err.message ? err.message : err }));
      return;
    }

    if (!plan.ok) {
      showError(planErrorMessage(plan));
      $('force-wrap').hidden = plan.code !== 'large-centre';
      $('result').hidden = true;
      return;
    }
    $('force-wrap').hidden = true;

    $('build').disabled = true;
    $('build').textContent = t('working');

    try {
      var items = [];
      plan.pages.forEach(function (page) {
        page.forEach(function (cell) {
          items.push({
            number: cell.number,
            payload: cell.payload,
            canvas: render.codeCanvas(plan, cell)
          });
        });
      });
      var previews = plan.pages.map(function (_p, pi) {
        return render.previewCanvas(plan,
          items.slice(pi * plan.per_page, pi * plan.per_page + plan.pages[pi].length));
      });
      var check = render.selfCheck(plan, items);

      state.plan = plan;
      state.items = items;
      state.previews = previews;
      state.check = check;
      renderResult(plan, check);
      $('result').hidden = false;

      render.buildPdf(plan, items).then(function (pdfBytes) {
        state.pdf = pdfBytes;
        state.zip = render.buildZip(plan, items, previews);
        $('pdf').disabled = false;
        $('zip').disabled = false;
        $('print').disabled = false;
        if (state.dir) { saveToDir(); }
      }).catch(function (err) {
        showError(t('err_generic', { msg: err && err.message ? err.message : err }));
      }).then(function () {
        $('build').disabled = false;
        $('build').textContent = t('build');
      });
    } catch (err) {
      showError(t('err_generic', { msg: err && err.message ? err.message : err }));
      $('build').disabled = false;
      $('build').textContent = t('build');
    }
  }

  function fmtCentre(plan) {
    return t('val_centre', { c: plan.clear,
                             p: (plan.cleared * 100).toFixed(1) + '%' });
  }

  function pdfName(plan) { return 'qr_sheets_' + plan.page + '.pdf'; }

  function renderResult(plan, check) {
    var rows = [
      ['row_version', 'v' + plan.version + ' (' + plan.modules + '×' +
                      plan.modules + '), ECC ' + plan.ecc],
      ['row_centre', fmtCentre(plan)],
      ['row_size', t('val_size', { mm: plan.side_mm.toFixed(2),
                                   px: plan.module_px, dpi: plan.dpi })],
      ['row_sheet', t('val_sheet', { page: plan.page.toUpperCase(),
                                     cols: plan.cols, rows: plan.rows,
                                     per: plan.per_page,
                                     pages: plan.pages.length })],
      ['row_numbers', t('val_numbers', { first: plan.numbers.first,
                                         last: plan.numbers.last })],
      ['row_files', t('val_files', { pdf: pdfName(plan) })]
    ];
    var dl = $('summary');
    dl.innerHTML = '';
    rows.forEach(function (pair) {
      var dt = document.createElement('dt');
      dt.textContent = t(pair[0]);
      var dd = document.createElement('dd');
      dd.textContent = pair[1];
      dl.appendChild(dt);
      dl.appendChild(dd);
    });

    var box = $('previews');
    box.innerHTML = '';
    state.previews.forEach(function (pv, i) {
      var fig = document.createElement('figure');
      var img = document.createElement('img');
      img.src = render.dataUrl(pv);
      img.alt = 'page ' + (i + 1);
      var cap = document.createElement('figcaption');
      cap.textContent = (i + 1) + ' / ' + state.previews.length;
      fig.appendChild(img);
      fig.appendChild(cap);
      box.appendChild(fig);
    });

    if (check && !check.hasDecoder) {
      $('check').textContent = t('check_none');
    } else if (check && plan.large_centre) {
      $('check').textContent = t('check_large', {
        p: (plan.cleared * 100).toFixed(0) + '%',
        d: check.decoded, n: check.total
      });
    } else if (check) {
      $('check').textContent = (check.decoded === check.total &&
                                check.centre === check.total)
        ? t('check_ok', { n: check.total })
        : t('check_mixed', { d: check.decoded, c: check.centre, n: check.total });
    }
  }

  function download(bytes, name, mime) {
    var blob = new Blob([bytes], { type: mime });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }

  function saveToDir() {
    var dir = state.dir;
    if (!dir) return;
    var writes = [];
    function write(handle, name, bytes) {
      return handle.getFileHandle(name, { create: true }).then(function (fh) {
        return fh.createWritable().then(function (w) {
          return w.write(bytes).then(function () { return w.close(); });
        });
      });
    }
    writes.push(write(dir, pdfName(state.plan), state.pdf));
    var codesDir = dir.getDirectoryHandle('codes', { create: true });
    var previewDir = dir.getDirectoryHandle('preview', { create: true });
    writes.push(codesDir.then(function (d) {
      return Promise.all(state.items.map(function (it) {
        return render.canvasBytes(it.canvas).then(function (b) {
          return write(d, render.pad(it.number) + '.png', b);
        });
      }));
    }));
    writes.push(previewDir.then(function (d) {
      return Promise.all(state.previews.map(function (pv, i) {
        return render.canvasBytes(pv).then(function (b) {
          return write(d, 'page-' + (i + 1) + '.png', b);
        });
      }));
    }));
    Promise.all(writes).then(function () {
      $('folder-name').textContent = t('saved_to') + ' ' + state.dirName;
    }).catch(function (err) {
      showError(t('err_generic', { msg: err && err.message ? err.message : err }));
    });
  }

  function pickFolder() {
    if (!window.showDirectoryPicker) return;
    window.showDirectoryPicker({ mode: 'readwrite' }).then(function (dir) {
      state.dir = dir;
      state.dirName = dir.name;
      $('folder-name').textContent = dir.name;
      $('save').hidden = false;
    }).catch(function () { /* cancelled */ });
  }

  function openPdf() {
    if (!state.pdf) return;
    var blob = new Blob([state.pdf], { type: 'application/pdf' });
    var url = URL.createObjectURL(blob);
    var win = window.open(url, '_blank');
    if (!win) download(state.pdf, pdfName(state.plan), 'application/pdf');
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
  }

  function init() {
    if (!$('phrases').value) $('phrases').value = SAMPLE;
    applyLang();

    $('lang-ru').addEventListener('click', function () { setLang('ru'); });
    $('lang-en').addEventListener('click', function () { setLang('en'); });
    $('build').addEventListener('click', build);
    $('pdf').addEventListener('click', function () {
      download(state.pdf, pdfName(state.plan), 'application/pdf');
    });
    $('zip').addEventListener('click', function () {
      download(state.zip, 'qr_codes.zip', 'application/zip');
    });
    $('print').addEventListener('click', openPdf);
    $('save').addEventListener('click', saveToDir);
    if (window.showDirectoryPicker) {
      $('pick').addEventListener('click', pickFolder);
    } else {
      $('pick').hidden = true;
      $('pick_none').textContent = t('pick_none');
    }
    ['pdf', 'zip', 'print'].forEach(function (id) { $(id).disabled = true; });
  }

  function setLang(next) {
    lang = next;
    try { localStorage.setItem('quest_lang', lang); } catch (e) { /* ignore */ }
    applyLang();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
