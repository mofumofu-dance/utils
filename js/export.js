/* export.js - CSV出力（Excel向けにUTF-8 BOM付き） */
(function (g) {
  'use strict';
  const KR = g.KR;

  function cell(v) {
    let s = v == null ? '' : String(v);
    if (/^[=+\-@]/.test(s)) s = "'" + s;      // CSVインジェクション対策
    return '"' + s.replace(/"/g, '""') + '"';
  }
  KR.toCsv = function (headers, rows) {
    return '\uFEFF' + [headers].concat(rows).map(function (r) { return r.map(cell).join(','); }).join('\r\n');
  };

  KR.csvFields = function (model, onlyApp) {
    const rows = [];
    (onlyApp ? [onlyApp] : model.apps).forEach(function (a) {
      a.flat.forEach(function (f) {
        rows.push([a.name, a.id, f.label, f.code, f.type, f.parent, f.required ? 'Y' : '', f.unique ? 'Y' : '',
          f.defaultValue === undefined ? '' : (typeof f.defaultValue === 'object' ? JSON.stringify(f.defaultValue) : f.defaultValue),
          f.options.join(' | '), f.expression,
          f.lookup && f.lookup.relatedApp ? f.lookup.relatedApp.app : '', f.reference && f.reference.relatedApp ? f.reference.relatedApp.app : '',
          (KR.STATUS[f.status] || {}).label, f.meaning, f.note]);
      });
    });
    return KR.toCsv(['アプリ名', 'アプリID', 'ラベル', 'フィールドコード', '型', '所属テーブル', '必須', '重複禁止', '初期値', '選択肢', '計算式/自動計算式',
      'ルックアップ参照先アプリ', '関連レコード参照先アプリ', '業務意味の状態', '業務上の意味', 'メモ'], rows);
  };
  KR.csvIssues = function (model, onlyApp) {
    const list = onlyApp ? onlyApp.issues : model.issues;
    return KR.toCsv(['アプリ名', 'アプリID', '優先度', '状態', '分類', '対象', '事実', '確認したいこと', '出所'],
      list.map(function (i) { return [i.app, i.appId, KR.PRIORITY[i.priority], (KR.STATUS[i.status] || {}).label, KR.CAT_LABEL[i.category] || i.category, i.target, i.fact, i.question, i.source === 'manual' ? '調査者' : '自動検出']; }));
  };
  KR.csvRelations = function (model) {
    return KR.toCsv(['種別', '参照元アプリ', '参照元ID', 'フィールド/アクション', '参照先アプリ', '参照先ID', '参照先読込済み', '詳細'],
      model.relations.map(function (r) { return [KR.KIND_LABEL[r.kind], r.fromName, r.fromId, r.fromField, r.toName, r.toId, r.resolved ? 'Y' : 'N', r.detail]; }));
  };

  KR.download = function (filename, text, mime) {
    const blob = new Blob([text], { type: mime || 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename; document.body.appendChild(a); a.click();
    setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(url); }, 0);
  };
})(typeof window !== 'undefined' ? window : globalThis);
