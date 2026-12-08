/* app.js - 画面制御（ドラッグ＆ドロップ、ナビ、検索、出力） */
(function () {
  'use strict';
  const KR = window.KR;
  const $ = function (s, r) { return (r || document).querySelector(s); };
  const $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  const state = { inputs: [], model: null, view: 'dashboard', activeTab: 'overview' };

  /* ---------- 読込 ---------- */
  function showErrors(list) {
    const box = $('#errors');
    if (!list.length) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    box.innerHTML = list.map(function (e) {
      return '<div class="err"><b>' + KR.esc(e.filename || '') + '</b> ' + KR.esc(e.error) +
        (e.detail ? '<div class="small">' + KR.esc(e.detail) + '</div>' : '') +
        (e.where ? '<div class="small mono">' + KR.esc(e.where) + '</div>' : '') + '</div>';
    }).join('');
  }

  function ingest(parsedList) {
    const errors = []; const normalized = [];
    parsedList.forEach(function (p) {
      if (!p.ok) { errors.push(p); return; }
      const n = KR.normalizeInput(p.data, p.filename);
      const v = KR.validateNormalized(n);
      if (!v.ok) { errors.push({ filename: p.filename, error: v.error, detail: v.detail, where: v.where }); return; }
      normalized.push(n);
    });
    showErrors(errors);
    if (!normalized.length) return;
    state.inputs = state.inputs.concat(normalized);
    rebuild();
  }

  function rebuild() {
    const merged = KR.mergeInputs(state.inputs);
    state.model = KR.analyze(merged);
    state.view = 'dashboard';
    renderNav();
    renderMain();
    $('#empty').hidden = true;
    $('#report-area').hidden = false;
    $$('.needs-data').forEach(function (b) { b.disabled = false; });
  }

  function readFiles(files) {
    const arr = Array.prototype.slice.call(files).filter(function (f) { return f; });
    if (!arr.length) return;
    Promise.all(arr.map(function (f) {
      return f.text().then(function (t) { return KR.parseJsonText(t, f.name); });
    })).then(ingest);
  }

  /* ---------- 描画 ---------- */
  function renderNav() {
    const m = state.model;
    let h = '<button class="nav-item' + (state.view === 'dashboard' ? ' active' : '') + '" data-view="dashboard">全体サマリー</button><div class="nav-sep">アプリ（' + m.apps.length + '）</div>';
    m.apps.forEach(function (a, i) {
      const hi = a.issues.filter(function (x) { return x.priority === 'high'; }).length;
      h += '<button class="nav-item' + (state.view === i ? ' active' : '') + '" data-view="' + i + '"><span>' + KR.esc(a.name) + '</span>' + (hi ? '<span class="cnt cnt-hi" title="高優先の論点">' + hi + '</span>' : '') + '</button>';
    });
    $('#nav').innerHTML = h;
  }

  function renderMain() {
    const m = state.model;
    const main = $('#report');
    if (state.view === 'dashboard') main.innerHTML = KR.renderDashboard(m);
    else {
      main.innerHTML = KR.renderApp(m.apps[state.view], m);
      setTab(state.activeTab, true);
    }
    applySearch();
  }

  function setTab(key, silent) {
    state.activeTab = key;
    $$('#report .tab').forEach(function (t) { t.classList.toggle('active', t.dataset.tab === key); });
    $$('#report .pane').forEach(function (p) { p.classList.toggle('active', p.dataset.pane === key); });
    if (!silent) applySearch();
  }

  /* ---------- 検索・絞り込み ---------- */
  function applySearch() {
    const q = ($('#q').value || '').trim().toLowerCase();
    const root = $('#report');
    const stSel = $('.flt-status', root); const tySel = $('.flt-type', root);
    const st = stSel ? stSel.value : ''; const ty = tySel ? tySel.value : '';
    let shown = 0, total = 0;
    $$('tr[data-row]', root).forEach(function (tr) {
      const pane = tr.closest('.pane');
      const inActive = !pane || pane.classList.contains('active');
      total += inActive ? 1 : 0;
      let ok = true;
      if (q && tr.textContent.toLowerCase().indexOf(q) < 0) ok = false;
      if (ok && st && tr.hasAttribute('data-status') && tr.dataset.status !== st && tr.closest('.fields-t')) ok = false;
      if (ok && ty && tr.hasAttribute('data-type') && tr.dataset.type !== ty) ok = false;
      tr.classList.toggle('hide', !ok);
      if (ok && inActive) shown++;
    });
    $('#q-count').textContent = (q || st || ty) ? shown + ' / ' + total + ' 行' : '';
  }

  /* ---------- イベント ---------- */
  function wire() {
    const dz = $('#dropzone');
    ['dragenter', 'dragover'].forEach(function (ev) { document.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.add('over'); }); });
    ['dragleave', 'drop'].forEach(function (ev) { document.addEventListener(ev, function (e) { e.preventDefault(); if (ev === 'drop' || e.target === document || e.relatedTarget === null) dz.classList.remove('over'); }); });
    document.addEventListener('drop', function (e) { if (e.dataTransfer && e.dataTransfer.files.length) readFiles(e.dataTransfer.files); });

    $('#file').addEventListener('change', function (e) { readFiles(e.target.files); e.target.value = ''; });
    $('#pick').addEventListener('click', function () { $('#file').click(); });
    $('#pick2').addEventListener('click', function () { $('#file').click(); });
    $('#paste-btn').addEventListener('click', function () {
      const t = $('#paste').value.trim(); if (!t) return;
      ingest([KR.parseJsonText(t, '(貼り付け)')]);
    });
    $('#sample2').addEventListener('click', loadSample);
    $('#clear').addEventListener('click', function () { state.inputs = []; state.model = null; $('#report-area').hidden = true; $('#empty').hidden = false; $('#nav').innerHTML = ''; showErrors([]); $$('.needs-data').forEach(function (b) { b.disabled = true; }); });

    $('#nav').addEventListener('click', function (e) {
      const b = e.target.closest('[data-view]'); if (!b) return;
      state.view = b.dataset.view === 'dashboard' ? 'dashboard' : +b.dataset.view; renderNav(); renderMain(); window.scrollTo(0, 0);
    });
    $('#report').addEventListener('click', function (e) {
      const t = e.target.closest('.tab'); if (t) { setTab(t.dataset.tab); return; }
      const a = e.target.closest('[data-goto-app]'); if (a) { e.preventDefault(); state.view = +a.dataset.gotoApp; renderNav(); renderMain(); window.scrollTo(0, 0); }
    });
    $('#report').addEventListener('change', function (e) { if (e.target.matches('.flt-status,.flt-type')) applySearch(); });
    $('#q').addEventListener('input', applySearch);

    $('#print').addEventListener('click', function () { window.print(); });
    $('#csv-fields').addEventListener('click', function () { if (state.model) KR.download('kintone_fields.csv', KR.csvFields(state.model, curApp())); });
    $('#csv-issues').addEventListener('click', function () { if (state.model) KR.download('kintone_issues.csv', KR.csvIssues(state.model, curApp())); });
    $('#csv-rel').addEventListener('click', function () { if (state.model) KR.download('kintone_relations.csv', KR.csvRelations(state.model)); });
  }
  function curApp() { return state.model && typeof state.view === 'number' ? state.model.apps[state.view] : null; }

  function loadSample() {
    if (location.protocol === 'file:' && window.KR_SAMPLE) { ingest([{ ok: true, data: window.KR_SAMPLE, filename: 'sample-report.json（埋め込み）' }]); return; }
    fetch('sample/sample-report.json').then(function (r) { if (!r.ok) throw new Error(r.status); return r.text(); })
      .then(function (t) { ingest([KR.parseJsonText(t, 'sample-report.json')]); })
      .catch(function () {
        // file:// で fetch できない場合は埋め込みサンプルを使う
        if (window.KR_SAMPLE) ingest([{ ok: true, data: window.KR_SAMPLE, filename: 'sample-report.json（埋め込み）' }]);
        else showErrors([{ filename: 'sample', error: 'サンプルを読み込めませんでした', detail: 'sample/sample-report.json を直接ドロップしてください。' }]);
      });
  }

  document.addEventListener('DOMContentLoaded', function () { wire(); $$('.needs-data').forEach(function (b) { b.disabled = true; }); });
})();
