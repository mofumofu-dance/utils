/* renderer.js - モデル -> HTML文字列（DOM非依存） */
(function (g) {
  'use strict';
  const KR = g.KR; const esc = KR.esc;

  KR.TABS = [
    { key: 'overview', label: 'アプリ概要' }, { key: 'fields', label: 'フィールド' },
    { key: 'relations', label: 'データ関係' }, { key: 'logic', label: '業務ロジック' },
    { key: 'form', label: 'フォーム' }, { key: 'views', label: '一覧' },
    { key: 'process', label: 'プロセス管理' }, { key: 'perms', label: 'アクセス権' },
    { key: 'custom', label: 'JS/CSS・プラグイン' }, { key: 'external', label: '外部連携・通知' },
    { key: 'issues', label: '論点・要確認' }
  ];
  const KIND_LABEL = { lookup: 'ルックアップ', reference: '関連レコード', action: 'アプリアクション', subtable: 'テーブル（サブテーブル）' };
  const CAT_LABEL = { coverage: '取得状況', relation: 'データ関係', logic: '業務ロジック', field: 'フィールド', customization: 'カスタマイズ', process: 'プロセス', integration: '外部連携', evidence: '証跡', other: 'その他' };

  /* ---------- 部品 ---------- */
  function table(headers, rows, cls) {
    if (!rows.length) return '';
    return '<div class="tw"><table class="' + (cls || '') + '"><thead><tr>' + headers.map(function (h) { return '<th>' + h + '</th>'; }).join('') + '</tr></thead><tbody>' +
      rows.map(function (r) {
        const attrs = r.attrs || ''; const cells = r.cells || r;
        return '<tr data-row ' + attrs + '>' + cells.map(function (c) { return '<td>' + (c == null ? '' : c) + '</td>'; }).join('') + '</tr>';
      }).join('') + '</tbody></table></div>';
  }
  function bar(pct, label) {
    return '<div class="bar" title="' + esc(label || '') + '"><div class="bar-in" style="width:' + Math.max(0, Math.min(100, pct)) + '%"></div><span>' + pct + '%</span></div>';
  }
  function card(label, value, sub, cls) {
    return '<div class="card ' + (cls || '') + '"><div class="card-v">' + esc(value) + '</div><div class="card-l">' + esc(label) + '</div>' + (sub ? '<div class="card-s">' + esc(sub) + '</div>' : '') + '</div>';
  }
  function code(s) { return '<code>' + esc(s) + '</code>'; }
  function pre(s) { return '<pre class="expr">' + esc(s) + '</pre>'; }
  function h3(t, extra) { return '<h3>' + t + (extra || '') + '</h3>'; }

  /** セクション状態バナー：未取得／取得エラー／取得済みだが空 */
  function secState(app, key, label, emptyIf) {
    const s = app.sec[key];
    if (s === 'missing') return '<div class="note note-nf">' + KR.badge('notfetched') + ' ' + esc(label) + ' は入力JSONに含まれていません。<b>「設定なし」ではなく未取得</b>です（権限不足・取得対象外の可能性）。</div>';
    if (s === 'error') return '<div class="note note-nf">' + KR.badge('notfetched') + ' ' + esc(label) + ' の取得に失敗：' + esc(app.secErr[key]) + '</div>';
    if (emptyIf) return '<div class="note">' + KR.badge('none') + ' ' + esc(label) + ' は取得できており、設定は存在しません。</div>';
    return '';
  }

  /* ---------- ダッシュボード ---------- */
  KR.renderDashboard = function (model) {
    const s = model.summary; const env = model.env || {};
    let h = '<h2>全体サマリー</h2>';
    const meta = [];
    if (env.environment && (env.environment.name || env.environment.domain)) meta.push('環境: ' + esc((env.environment.name || '') + (env.environment.domain ? ' (' + env.environment.domain + ')' : '')));
    if (env.generatedAt) meta.push('取得日時: ' + esc(env.generatedAt));
    if (env.schemaVersion) meta.push('schemaVersion: ' + esc(env.schemaVersion));
    if (meta.length) h += '<p class="muted">' + meta.join(' ／ ') + '</p>';
    if (model.warnings.length) h += '<div class="note note-warn">' + model.warnings.map(esc).join('<br>') + '</div>';

    h += '<div class="cards">' +
      card('アプリ数', s.apps) + card('フィールド数', s.fields) + card('サブテーブル', s.subtable) +
      card('計算・自動計算', s.calc) + card('ルックアップ', s.lookup) + card('関連レコード', s.reference) +
      card('JS/CSSあり', s.jsApps + ' アプリ') + card('プラグイン', s.plugins) +
      card('論点・要確認', s.issues, '高優先 ' + s.issuesHigh + '件', s.issuesHigh ? 'card-warn' : '') +
      card('参照先未読込', s.unresolved, '他アプリへの参照', s.unresolved ? 'card-warn' : '') + '</div>';

    h += h3('アプリ別の調査状況');
    h += '<p class="muted small">「取得カバー率」＝設定情報11セクションのうち取得できた割合。「業務意味の記入率」＝フィールドの業務上の意味を人が記入（確認済み／推定）した割合。</p>';
    h += table(['アプリ', 'ID', 'フィールド', '取得カバー率', '業務意味の記入率', '論点（高/全）', 'JS/CSS', 'プラグイン'],
      model.apps.map(function (a, i) {
        const hi = a.issues.filter(function (x) { return x.priority === 'high'; }).length;
        return ['<a href="#" data-goto-app="' + i + '">' + esc(a.name) + '</a>', esc(a.id || '-'), a.stats.fields,
          bar(a.stats.coverage, a.stats.sectionsRetrieved + '/' + a.stats.sectionsTotal + ' セクション'),
          bar(a.stats.meaningRate, a.stats.meaningDone + '/' + a.stats.fields + ' フィールド'),
          hi + ' / ' + a.issues.length, a.stats.js + ' / ' + a.stats.css, a.stats.plugins];
      }));

    h += h3('アプリ間のデータ関係');
    h += relationSvg(model);
    const ext = model.relations.filter(function (r) { return r.kind !== 'subtable'; });
    if (ext.length) {
      h += table(['種別', '参照元アプリ', 'フィールド/アクション', '参照先アプリ', '詳細'], ext.map(function (r) {
        return [esc(KIND_LABEL[r.kind]), esc(r.fromName), code(r.fromField), r.resolved ? esc(r.toName) : '<span class="unres">' + esc(r.toName) + '</span>', esc(r.detail)];
      }));
    } else h += '<p class="muted">アプリ間の参照（ルックアップ／関連レコード／アプリアクション）は検出されませんでした。</p>';

    const top = model.issues.filter(function (i) { return i.priority === 'high'; }).slice(0, 10);
    if (top.length) {
      h += h3('高優先の論点（上位' + top.length + '件）');
      h += table(['アプリ', '分類', '事実', '確認したいこと'], top.map(function (i) { return [esc(i.app), esc(CAT_LABEL[i.category] || i.category), esc(i.fact), esc(i.question)]; }));
    }
    return h;
  };

  function relationSvg(model) {
    const nodes = []; const idx = {};
    function node(id, name, resolved) { const k = id || name; if (idx[k] == null) { idx[k] = nodes.length; nodes.push({ id: id, name: name, resolved: resolved }); } return idx[k]; }
    model.apps.forEach(function (a, i) { node(a.id || ('#' + i), a.name, true); });
    const edges = model.relations.filter(function (r) { return r.kind !== 'subtable' && r.fromId !== r.toId; });
    edges.forEach(function (r) { node(r.toId, r.toName, r.resolved); });
    if (!edges.length && nodes.length < 2) return '';
    const W = 820, H = Math.max(300, 200 + Math.min(nodes.length, 12) * 22);
    const cx = W / 2, cy = H / 2, rx = W / 2 - 110, ry = H / 2 - 50;
    nodes.forEach(function (n, i) {
      if (nodes.length === 1) { n.x = cx; n.y = cy; return; }
      const a = -Math.PI / 2 + 2 * Math.PI * i / nodes.length; n.x = cx + rx * Math.cos(a); n.y = cy + ry * Math.sin(a);
    });
    const COL = { lookup: '#0969da', reference: '#1a7f37', action: '#bc4c00' };
    let s = '<div class="svgw"><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="アプリ間のデータ関係図"><defs>';
    Object.keys(COL).forEach(function (k) { s += '<marker id="ar-' + k + '" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="' + COL[k] + '"/></marker>'; });
    s += '</defs>';
    const pairTotal = {}; const pairSeen = {};
    function pkey(r) { return [r.fromId || r.fromName, r.toId || r.toName].sort().join('|'); }
    edges.forEach(function (r) { const k = pkey(r); pairTotal[k] = (pairTotal[k] || 0) + 1; });
    edges.forEach(function (r) {
      const a = nodes[idx[r.fromId || r.fromName]]; const b = nodes[idx[r.toId || r.toName]]; if (!a || !b) return;
      const k = pkey(r); const n = pairSeen[k] = (pairSeen[k] || 0) + 1;
      // 垂直方向は「ソート順で先のノード→後のノード」に固定し、双方向の線が重ならないようにする
      const first = (a.name < b.name) ? a : b; const second = first === a ? b : a;
      const dx = second.x - first.x, dy = second.y - first.y; const len = Math.sqrt(dx * dx + dy * dy) || 1;
      const off = (n - (pairTotal[k] + 1) / 2) * 44;
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const qx = mx - dy / len * off, qy = my + dx / len * off;
      const sh = 0.16;
      const ax = a.x + (qx - a.x) * sh, ay = a.y + (qy - a.y) * sh; const bx = b.x + (qx - b.x) * sh, by = b.y + (qy - b.y) * sh;
      s += '<path d="M' + ax.toFixed(1) + ',' + ay.toFixed(1) + ' Q' + qx.toFixed(1) + ',' + qy.toFixed(1) + ' ' + bx.toFixed(1) + ',' + by.toFixed(1) + '" fill="none" stroke="' + COL[r.kind] + '" stroke-width="1.6" marker-end="url(#ar-' + r.kind + ')"><title>' + esc(KIND_LABEL[r.kind] + ': ' + r.fromName + '.' + r.fromField + ' → ' + r.toName) + '</title></path>';
      s += '<text x="' + ((ax + 2 * qx + bx) / 4).toFixed(1) + '" y="' + ((ay + 2 * qy + by) / 4 - 4).toFixed(1) + '" font-size="10" fill="' + COL[r.kind] + '" text-anchor="middle" paint-order="stroke" stroke="#fff" stroke-width="3">' + esc(r.fromField) + '</text>';
    });
    nodes.forEach(function (n) {
      const label = n.name.length > 16 ? n.name.slice(0, 15) + '…' : n.name;
      s += '<g class="nd ' + (n.resolved ? '' : 'nd-unres') + '"><title>' + esc(n.name) + '</title><rect x="' + (n.x - 68).toFixed(1) + '" y="' + (n.y - 17).toFixed(1) + '" width="136" height="34" rx="8"/><text x="' + n.x.toFixed(1) + '" y="' + (n.y + 4).toFixed(1) + '" text-anchor="middle" font-size="12">' + esc(label) + '</text></g>';
    });
    s += '</svg><div class="legend"><span style="color:#0969da">━ ルックアップ</span><span style="color:#1a7f37">━ 関連レコード</span><span style="color:#bc4c00">━ アプリアクション</span><span class="unres">点線枠 ＝ 未読込アプリ</span></div></div>';
    return s;
  }

  /* ---------- アプリ詳細 ---------- */
  KR.renderApp = function (app, model) {
    const nTab = {}; nTab.issues = app.issues.length;
    let h = '<div class="app-head"><h2>' + esc(app.name) + '</h2><span class="muted">アプリID: ' + esc(app.id || '(不明)') + (app.sourceFile ? ' ／ 読込元: ' + esc(app.sourceFile) : '') + '</span></div>';
    h += '<div class="tabs" role="tablist">' + KR.TABS.map(function (t, i) {
      return '<button class="tab' + (i === 0 ? ' active' : '') + '" role="tab" data-tab="' + t.key + '">' + t.label + (nTab[t.key] ? ' <span class="cnt">' + nTab[t.key] + '</span>' : '') + '</button>';
    }).join('') + '</div>';
    const P = { overview: pOverview, fields: pFields, relations: pRelations, logic: pLogic, form: pForm, views: pViews, process: pProcess, perms: pPerms, custom: pCustom, external: pExternal, issues: pIssues };
    KR.TABS.forEach(function (t, i) {
      h += '<section class="pane' + (i === 0 ? ' active' : '') + '" data-pane="' + t.key + '"><h2 class="print-h">' + esc(app.name) + ' — ' + t.label + '</h2>' + P[t.key](app, model) + '</section>';
    });
    return h;
  };

  function pOverview(app) {
    const st = app.stats; const inv = app.investigation || {}; const info = app.info || {};
    let h = '<div class="cards">' + card('フィールド', st.fields) + card('必須', st.required) + card('計算/自動計算', st.calc + st.autoCalc) +
      card('ルックアップ', st.lookup) + card('関連レコード', st.reference) + card('テーブル', st.subtable) + card('一覧', st.views) +
      card('JS / CSS', st.js + ' / ' + st.css) + card('プラグイン', st.plugins) + card('論点', st.issues) + '</div>';
    h += h3('基本情報（API取得）');
    const rows = [['アプリ名', app.name], ['アプリID', app.id], ['アプリコード', info.code], ['説明', info.description], ['スペースID', info.spaceId], ['作成', (info.createdAt || '') + ' ' + ((info.creator && (info.creator.name || info.creator.code)) || '')], ['更新', (info.modifiedAt || '') + ' ' + ((info.modifier && (info.modifier.name || info.modifier.code)) || '')]]
      .filter(function (r) { return r[1] && String(r[1]).trim(); });
    h += rows.length ? table(['項目', '値'], rows.map(function (r) { return [esc(r[0]), esc(r[1])]; }), 'kv') : '<p class="muted">アプリ基本情報は入力に含まれていません。</p>';
    h += h3('業務上の意味（調査者の記入）');
    const ist = KR.normStatus(inv.status) || 'unsurveyed';
    const irows = [['目的', inv.purpose], ['レコードの単位', inv.recordUnit], ['利用者', KR.arr(inv.users).join('、')], ['備考', inv.note || inv.memo]].filter(function (r) { return r[1]; });
    h += '<p>状態：' + KR.badge(ist) + '</p>';
    h += irows.length ? table(['項目', '内容'], irows.map(function (r) { return [esc(r[0]), esc(r[1])]; }), 'kv') : '<p class="muted">investigation（業務上の意味）はまだ記入されていません。</p>';
    if (KR.arr(inv.evidence).length) h += '<p class="small">証跡：' + KR.arr(inv.evidence).map(function (e) { return esc(KR.isObj(e) ? ((e.type || '') + ' ' + (e.label || '')) : e); }).join(' ／ ') + '</p>';
    h += h3('設定情報の取得状況');
    h += table(['セクション', '状態'], KR.SECTIONS.map(function (s) {
      const v = app.sec[s.key]; return [esc(s.label), v === 'retrieved' ? KR.badge('confirmed').replace('確認済み', '取得済み') : KR.badge('notfetched') + (v === 'error' ? ' ' + esc(app.secErr[s.key]) : '')];
    }));
    return h;
  }

  function fieldSetting(f) {
    const p = [];
    const d = f.def;
    if (f.defaultValue !== undefined && f.defaultValue !== '' && !(Array.isArray(f.defaultValue) && !f.defaultValue.length)) p.push('初期値: ' + KR.short(f.defaultValue, 40));
    if (f.options.length) p.push('選択肢: ' + f.options.join(' / '));
    if (d.maxLength) p.push('最大文字数: ' + d.maxLength);
    if (d.minLength) p.push('最小文字数: ' + d.minLength);
    if (d.minValue !== undefined && d.minValue !== '') p.push('最小値: ' + d.minValue);
    if (d.maxValue !== undefined && d.maxValue !== '') p.push('最大値: ' + d.maxValue);
    if (d.digit) p.push('桁区切り');
    if (d.displayScale) p.push('小数桁: ' + d.displayScale);
    if (d.unit) p.push('単位: ' + d.unit);
    if (d.format) p.push('形式: ' + d.format);
    if (f.expression) p.push((f.isCalc ? '計算式: ' : '自動計算式: ') + KR.short(f.expression, 60));
    if (f.lookup && f.lookup.relatedApp) p.push('ルックアップ→アプリ' + f.lookup.relatedApp.app);
    if (f.reference && f.reference.relatedApp) p.push('関連レコード→アプリ' + f.reference.relatedApp.app);
    if (Array.isArray(d.entities) && d.entities.length) p.push('既定: ' + d.entities.map(KR.entityText).join(', '));
    if (d.protocol) p.push('リンク種別: ' + d.protocol);
    if (d.thumbnailSize) p.push('サムネイル: ' + d.thumbnailSize);
    return p.map(esc).join('<br>');
  }

  function pFields(app) {
    let h = secState(app, 'fields', 'フィールド', app.sec.fields === 'retrieved' && !app.flat.length);
    if (!app.flat.length) return h;
    const types = Object.keys(app.stats.typeCount).sort();
    h += '<div class="toolbar-inline"><label>業務意味の状態 <select class="flt-status"><option value="">すべて</option>' +
      Object.keys(KR.STATUS).map(function (k) { return '<option value="' + k + '">' + KR.STATUS[k].label + '</option>'; }).join('') + '</select></label>' +
      '<label>型 <select class="flt-type"><option value="">すべて</option>' + types.map(function (t) { return '<option value="' + esc(t) + '">' + esc(KR.TYPE_LABEL[t] || t) + '</option>'; }).join('') + '</select></label></div>';
    h += '<p class="muted small">1フィールド1行。テーブル内のフィールドは「所属テーブル」に親を表示。構造はAPI取得、「業務意味の状態」は調査者の記入に基づきます。</p>';
    h += table(['#', 'ラベル', 'フィールドコード', '型', '必須', '重複禁止', '設定', '所属テーブル', '業務意味の状態', '業務上の意味・メモ'],
      app.flat.map(function (f, i) {
        return { attrs: 'data-status="' + f.status + '" data-type="' + esc(f.type) + '"',
          cells: [i + 1, esc(f.label), code(f.code), esc(KR.TYPE_LABEL[f.type] || f.type), f.required ? '●' : '', f.unique ? '●' : '', fieldSetting(f),
            f.parent ? code(f.parent) : '', KR.badge(f.status), esc([f.meaning, f.note].filter(Boolean).join(' / '))] };
      }), 'fields-t');
    return h;
  }

  function pRelations(app, model) {
    const mine = model.relations.filter(function (r) { return r.fromId === app.id && r.fromName === app.name; });
    const incoming = model.relations.filter(function (r) { return r.toId === app.id && r.fromId !== app.id && r.kind !== 'subtable'; });
    let h = h3('このアプリから出ていく関係');
    h += mine.length ? table(['種別', 'フィールド/アクション', '参照先', '詳細'], mine.map(function (r) {
      return [esc(KIND_LABEL[r.kind]), code(r.fromField), r.resolved ? esc(r.toName) : '<span class="unres">' + esc(r.toName) + '</span>', esc(r.detail)];
    })) : '<p class="muted">検出されませんでした（フィールド情報が未取得の場合は、設定なしではなく未取得の可能性があります）。</p>';
    h += h3('このアプリを参照しているアプリ');
    h += incoming.length ? table(['種別', '参照元アプリ', 'フィールド/アクション', '詳細'], incoming.map(function (r) {
      return [esc(KIND_LABEL[r.kind]), esc(r.fromName), code(r.fromField), esc(r.detail)];
    })) : '<p class="muted">読み込んだアプリの中には見つかりませんでした。</p>';
    h += '<div class="small muted">参照元の確認は、読み込んだJSONの範囲に限られます。</div>';
    return h;
  }

  function pLogic(app) {
    let h = h3('計算フィールド・自動計算');
    h += secState(app, 'fields', 'フィールド', false);
    h += app.calcs.length ? table(['区分', 'コード', 'ラベル', '式', '参照フィールド', '所属テーブル', '業務意味の状態'], app.calcs.map(function (c) {
      return [esc(c.kind), code(c.code), esc(c.label), pre(c.expression), c.refs.map(code).join(' ') || '<span class="muted">-</span>', c.parent ? code(c.parent) : '', KR.badge(c.status)];
    })) : (app.sec.fields === 'retrieved' ? '<p class="muted">計算式を持つフィールドはありません。</p>' : '');
    h += h3('ルックアップ（コピー先フィールドを含む）');
    const lks = app.flat.filter(function (f) { return f.lookup; });
    h += lks.length ? table(['フィールド', '参照先アプリ', 'キー', 'コピーするフィールド', '絞込条件'], lks.map(function (f) {
      const lk = f.lookup;
      return [code(f.code) + ' ' + esc(f.label), esc(lk.relatedApp ? lk.relatedApp.app + (lk.relatedApp.code ? ' (' + lk.relatedApp.code + ')' : '') : ''), code(lk.relatedKeyField || ''),
        KR.arr(lk.fieldMappings).map(function (m) { return code(m.relatedField) + '→' + code(m.field); }).join('<br>'), esc(lk.filterCond || '')];
    })) : '<p class="muted">なし</p>';
    h += h3('関連レコード一覧');
    const rfs = app.flat.filter(function (f) { return f.reference; });
    h += rfs.length ? table(['フィールド', '参照先アプリ', '結合条件', '表示フィールド', '絞込/件数'], rfs.map(function (f) {
      const r = f.reference; const c = r.condition || {};
      return [code(f.code) + ' ' + esc(f.label), esc(r.relatedApp ? r.relatedApp.app : ''), code(c.field || '') + ' = ' + code(c.relatedField || ''), KR.arr(r.displayFields).map(code).join(' '), esc((r.filterCond || '') + (r.size ? ' / ' + r.size + '件' : ''))];
    })) : '<p class="muted">なし</p>';
    h += h3('プロセス管理（要約）');
    h += app.process && app.process.enable ? '<p>有効：ステータス ' + Object.keys(app.process.states || {}).length + '件／アクション ' + KR.arr(app.process.actions).length + '件（詳細は「プロセス管理」タブ）</p>' : (app.sec.process === 'retrieved' ? '<p>' + KR.badge('none') + ' プロセス管理は無効です。</p>' : secState(app, 'process', 'プロセス管理'));
    h += h3('JavaScript/CSS・プラグイン・アプリアクション（要約）');
    h += '<p>JS ' + app.stats.js + '件 / CSS ' + app.stats.css + '件 / プラグイン ' + app.stats.plugins + '件 / アプリアクション ' + KR.arr(app.actions).length + '件。JSの処理内容はソース確認が必要です（ファイル名とURLのみ自動表示）。</p>';
    const iv = app.investigation || {};
    if (iv.logic) h += h3('調査者メモ（業務ロジック）') + '<p>' + esc(iv.logic) + '</p>';
    return h;
  }

  function fcell(f, app) {
    const w = f.size && f.size.width ? parseInt(f.size.width, 10) : (f.size && f.size.innerHeight ? 300 : 200);
    const style = 'flex:0 1 ' + (w || 200) + 'px';
    if (f.type === 'LABEL') return '<div class="fc fc-label" style="' + style + '">' + esc(String(f.label || '').replace(/<[^>]*>/g, '')) + '</div>';
    if (f.type === 'SPACER') return '<div class="fc fc-spacer" style="' + style + '">（スペース' + (f.elementId ? ' ' + esc(f.elementId) : '') + '）</div>';
    if (f.type === 'HR') return '<div class="fc fc-hr" style="flex:1 1 100%"><hr></div>';
    const d = app.fmap[f.code] || {};
    return '<div class="fc" style="' + style + '" data-st="' + (d.status || 'unsurveyed') + '"><div class="fc-l">' + esc(d.label || f.code) + (d.required ? '<span class="req">*</span>' : '') + '</div><div class="fc-t">' + code(f.code || '') + ' <span class="muted">' + esc(KR.TYPE_LABEL[f.type] || f.type) + '</span></div></div>';
  }
  function layoutHtml(layout, app) {
    return KR.arr(layout).map(function (row) {
      if (!KR.isObj(row)) return '';
      if (row.type === 'ROW') return '<div class="frow">' + KR.arr(row.fields).map(function (f) { return fcell(f, app); }).join('') + '</div>';
      if (row.type === 'GROUP') { const d = app.fmap[row.code] || {}; return '<fieldset class="fgroup"><legend>グループ: ' + esc(d.label || row.code) + ' ' + code(row.code) + (row.openGroup ? '（開）' : '') + '</legend>' + layoutHtml(row.layout, app) + '</fieldset>'; }
      if (row.type === 'SUBTABLE') { const d = app.fmap[row.code] || {}; return '<div class="ftable"><div class="ftable-h">テーブル: ' + esc(d.label || row.code) + ' ' + code(row.code) + '</div><div class="frow">' + KR.arr(row.fields).map(function (f) { return fcell(f, app); }).join('') + '</div></div>'; }
      return '';
    }).join('');
  }
  function pForm(app) {
    let h = secState(app, 'layout', 'フォームレイアウト', app.sec.layout === 'retrieved' && !app.layout.length);
    if (app.layout.length) {
      h += '<p class="muted small">配置のイメージ図です（幅はAPIのsize.widthを反映）。</p><div class="form-prev">' + layoutHtml(app.layout, app) + '</div>';
    }
    return h;
  }

  function pViews(app) {
    let h = secState(app, 'views', '一覧（ビュー）', app.sec.views === 'retrieved' && !app.views.length);
    if (!app.views.length) return h;
    h += table(['順', '名前', '種類', 'ID', '表示フィールド', '絞込条件', '並び順', '備考'], app.views.map(function (v, i) {
      const type = v.type + (v.builtinType ? '（' + v.builtinType + '）' : '');
      const note = [v.date ? '日付: ' + v.date : '', v.title ? 'タイトル: ' + v.title : '', v.device ? '端末: ' + v.device : '', v.pager === false ? 'ページャーなし' : '', v.html ? 'カスタムHTML' : ''].filter(Boolean).join(' / ');
      return [i + 1, esc(v.name), esc(type), esc(v.id || ''), KR.arr(v.fields).map(code).join(' '), esc(v.filterCond || ''), esc(v.sort || ''), esc(note)];
    }));
    return h;
  }

  function assignee(a) {
    if (!KR.isObj(a)) return '';
    const t = { ONE: '1人', ALL: '全員', ANY: '誰か1人' }[a.type] || a.type || '';
    return esc(t) + (KR.arr(a.entities).length ? ': ' + KR.arr(a.entities).map(function (e) { return esc(KR.entityText(e)); }).join(', ') : '');
  }
  function pProcess(app) {
    const p = app.process;
    let h = secState(app, 'process', 'プロセス管理', false);
    if (!p) return h;
    if (!p.enable) return h + '<div class="note">' + KR.badge('none') + ' プロセス管理は無効です（取得済み）。</div>';
    const states = Object.keys(p.states || {}).map(function (k) { return p.states[k]; }).sort(function (a, b) { return (+a.index || 0) - (+b.index || 0); });
    h += '<div class="chain">' + states.map(function (s) { return '<span class="chip">' + esc(s.name) + '</span>'; }).join('<span class="arrow">→</span>') + '</div>';
    h += h3('ステータス');
    h += table(['順', 'ステータス', '作業者'], states.map(function (s, i) { return [i, esc(s.name), assignee(s.assignee)]; }));
    h += h3('アクション（遷移）');
    h += KR.arr(p.actions).length ? table(['アクション名', '遷移元', '遷移先', '実行条件'], KR.arr(p.actions).map(function (a) { return [esc(a.name), esc(a.from), esc(a.to), esc(a.filterCond || '')]; })) : '<p class="muted">アクションなし</p>';
    const pm = (app.investigation || {}).processMeaning;
    h += h3('業務上の意味（調査者の記入）') + (pm ? '<p>' + esc(KR.isObj(pm) ? JSON.stringify(pm) : pm) + '</p>' : '<p class="muted">未記入</p>');
    return h;
  }

  function pPerms(app) {
    let h = h3('アプリのアクセス権') + secState(app, 'appAcl', 'アプリのアクセス権', app.sec.appAcl === 'retrieved' && !app.appAcl.length);
    const flags = ['appEditable', 'recordViewable', 'recordAddable', 'recordEditable', 'recordDeletable', 'recordImportable', 'recordExportable'];
    const fl = ['アプリ管理', '閲覧', '追加', '編集', '削除', '取込', '出力'];
    if (app.appAcl.length) h += table(['対象'].concat(fl), app.appAcl.map(function (r) { return [esc(KR.entityText(r))].concat(flags.map(function (k) { return r[k] ? '●' : ''; })); }));
    h += h3('レコードのアクセス権') + secState(app, 'recordAcl', 'レコードのアクセス権', app.sec.recordAcl === 'retrieved' && !app.recordAcl.length);
    if (app.recordAcl.length) h += table(['条件', '対象', '閲覧', '編集', '削除'], app.recordAcl.map(function (r) {
      return [esc(r.filterCond || '(すべて)'), KR.arr(r.entities).map(function (e) { return esc(KR.entityText(e)); }).join('<br>'),
        KR.arr(r.entities).map(function (e) { return e.viewable ? '●' : '-'; }).join('<br>'), KR.arr(r.entities).map(function (e) { return e.editable ? '●' : '-'; }).join('<br>'), KR.arr(r.entities).map(function (e) { return e.deletable ? '●' : '-'; }).join('<br>')];
    }));
    h += h3('フィールドのアクセス権') + secState(app, 'fieldAcl', 'フィールドのアクセス権', app.sec.fieldAcl === 'retrieved' && !app.fieldAcl.length);
    if (app.fieldAcl.length) h += table(['フィールド', '対象', 'アクセス'], app.fieldAcl.map(function (r) {
      const lab = (app.fmap[r.code] || {}).label || '';
      return [code(r.code) + ' ' + esc(lab), KR.arr(r.entities).map(function (e) { return esc(KR.entityText(e)); }).join('<br>'), KR.arr(r.entities).map(function (e) { return esc({ NONE: '不可', READ: '閲覧', WRITE: '編集' }[e.accessibility] || e.accessibility); }).join('<br>')];
    }));
    return h;
  }

  function pCustom(app) {
    let h = h3('JavaScript / CSS') + secState(app, 'customization', 'JavaScript/CSS', app.sec.customization === 'retrieved' && !app.jsFiles.length);
    if (app.customization && app.customization.scope) h += '<p class="small">適用範囲: ' + esc(app.customization.scope) + '</p>';
    if (app.jsFiles.length) h += table(['端末', '種別', '指定方法', 'URL / ファイル名', '外部ドメイン'], app.jsFiles.map(function (x) { return [esc(x.device), esc(x.kind), esc(x.type), esc(x.label), x.external ? KR.badge('check').replace('要確認', '外部') : '']; }));
    const iv = (app.investigation || {}).customization;
    if (iv) h += '<p><b>調査者メモ:</b> ' + esc(KR.isObj(iv) || Array.isArray(iv) ? JSON.stringify(iv) : iv) + '</p>';
    else if (app.jsFiles.length) h += '<p class="muted">処理概要は未記入（ソースを確認して investigation.customization に追記してください）。</p>';
    h += h3('プラグイン') + secState(app, 'plugins', 'プラグイン', app.sec.plugins === 'retrieved' && !app.plugins.length);
    const pp = (app.investigation || {}).plugins || {};
    if (app.plugins.length) h += table(['ID', '名前', '有効', '用途（調査者記入）'], app.plugins.map(function (p) {
      const id = p.id || ''; const purpose = KR.isObj(pp) ? pp[id] : '';
      return [esc(id), esc(p.name || ''), p.enabled === false ? '無効' : '有効', purpose ? esc(purpose) : '<span class="muted">未記入</span>'];
    }));
    return h;
  }

  function pExternal(app) {
    let h = h3('アプリアクション') + secState(app, 'actions', 'アプリアクション', app.sec.actions === 'retrieved' && !app.actions.length);
    if (app.actions.length) h += table(['名前', '連携先アプリ', 'マッピング', '条件'], app.actions.map(function (a) {
      return [esc(a.name), esc(a.destApp ? a.destApp.app + (a.destApp.code ? ' (' + a.destApp.code + ')' : '') : ''), KR.arr(a.mappings).map(function (m) { return esc((m.srcType === 'FIELD' ? m.srcField : '[' + m.srcType + ']') + '→' + m.destField); }).join('<br>'), esc(a.filterCond || '')];
    }));
    h += h3('通知') + secState(app, 'notifications', '通知', app.sec.notifications === 'retrieved' && !Object.keys(app.notifications || {}).length);
    if (app.notifications && Object.keys(app.notifications).length) {
      ['general', 'perRecord', 'reminder'].forEach(function (k) {
        if (app.notifications[k] != null) h += '<details class="det"><summary>' + { general: '一般通知', perRecord: 'レコード条件通知', reminder: 'リマインダー' }[k] + '</summary>' + KR.jsonTree(app.notifications[k], 1) + '</details>';
      });
    }
    h += h3('Webhook') + (app.webhooks != null ? KR.jsonTree(app.webhooks, 1) : '<p class="muted">入力に含まれていません（未取得）。</p>');
    const ext = app.jsFiles.filter(function (x) { return x.external; });
    h += h3('外部ドメインのJS/CSS') + (ext.length ? '<ul>' + ext.map(function (x) { return '<li>' + esc(x.kind + ' ' + x.label) + '</li>'; }).join('') + '</ul>' : '<p class="muted">検出されませんでした。</p>');
    const iv = (app.investigation || {}).integrations;
    h += h3('外部連携（調査者の記入）') + (iv ? '<p>' + esc(KR.isObj(iv) || Array.isArray(iv) ? JSON.stringify(iv) : iv) + '</p>' : '<p class="muted">未記入（実行主体・認証・エラー時の挙動を確認）</p>');
    return h;
  }

  KR.issueRows = function (issues) {
    return issues.map(function (i) {
      return { attrs: 'data-status="' + i.status + '"', cells: [KR.prioBadge(i.priority), KR.badge(i.status), esc(CAT_LABEL[i.category] || i.category), i.target ? code(i.target) : '', esc(i.fact), esc(i.question), i.source === 'manual' ? '調査者' : '自動検出'] };
    });
  };
  function pIssues(app) {
    if (!app.issues.length) return '<p class="muted">論点はありません。</p>';
    const order = { high: 0, medium: 1, low: 2 };
    const sorted = app.issues.slice().sort(function (a, b) { return order[a.priority] - order[b.priority]; });
    return '<p class="muted small">自動検出ルール＋調査者が investigation.issues に記入した論点。「取得できず」は設定なしとは別扱いです。</p>' +
      table(['優先度', '状態', '分類', '対象', '事実', '確認したいこと', '出所'], KR.issueRows(sorted));
  }

  KR.CAT_LABEL = CAT_LABEL; KR.KIND_LABEL = KIND_LABEL;
})(typeof window !== 'undefined' ? window : globalThis);
