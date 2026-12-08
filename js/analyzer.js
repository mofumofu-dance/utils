/* analyzer.js - 正規化済みデータからレポート用モデルを作る
 * 方針：APIで取れた「構造（事実）」と、人が記入した「業務上の意味（investigation）」を分ける。
 *       取得できなかったものを「設定なし」と表示しない。
 */
(function (g) {
  'use strict';
  const KR = g.KR;

  const CALC_FUNCS = ['IF', 'AND', 'OR', 'NOT', 'SUM', 'ROUND', 'ROUNDUP', 'ROUNDDOWN', 'CONTAINS', 'DATE_FORMAT', 'YEN', 'AVERAGE', 'MAX', 'MIN',
    'COUNT', 'TRUE', 'FALSE', 'FIND', 'LEN', 'LEFT', 'RIGHT', 'MID', 'ABS', 'SUBSTITUTE', 'CONCAT', 'TEXT', 'TODAY', 'NOW'];

  function optionList(def) {
    if (!KR.isObj(def.options)) return [];
    return Object.keys(def.options).map(function (k) { return def.options[k]; })
      .sort(function (a, b) { return (+a.index || 0) - (+b.index || 0); })
      .map(function (o) { return o.label; });
  }

  function exprIdentifiers(expr) {
    const noStr = String(expr).replace(/"(?:[^"\\]|\\.)*"/g, '""');
    const out = [];
    const re = /[A-Za-z_][A-Za-z0-9_]*/g; let m;
    while ((m = re.exec(noStr))) {
      const after = noStr.slice(re.lastIndex).match(/^\s*(.)/);
      if (after && after[1] === '(') continue;
      if (CALC_FUNCS.indexOf(m[0].toUpperCase()) >= 0) continue;
      if (out.indexOf(m[0]) < 0) out.push(m[0]);
    }
    return out;
  }
  function exprRefs(expr, codes) {
    const refs = [];
    codes.forEach(function (c) {
      if (!c) return;
      let re;
      try { re = new RegExp('(?<![A-Za-z0-9_])' + KR.regexEscape(c) + '(?![A-Za-z0-9_])'); } catch (e) { return; }
      if (re.test(expr)) refs.push(c);
    });
    return refs;
  }

  /* レイアウトに登場するコードを集める */
  function layoutCodes(layout, acc) {
    acc = acc || {};
    KR.arr(layout).forEach(function (row) {
      if (!KR.isObj(row)) return;
      if (row.type === 'ROW') KR.arr(row.fields).forEach(function (f) { if (f && f.code) acc[f.code] = true; });
      else if (row.type === 'GROUP') { if (row.code) acc[row.code] = true; layoutCodes(row.layout, acc); }
      else if (row.type === 'SUBTABLE') {
        if (row.code) acc[row.code] = true;
        KR.arr(row.fields).forEach(function (f) { if (f && f.code) acc[f.code] = true; });
      }
    });
    return acc;
  }

  function flatFields(app) {
    const out = [];
    const inv = (app.investigation && app.investigation.fields) || {};
    function push(def, code, parent) {
      const c = def.code || code;
      const iv = KR.isObj(inv) ? (inv[c] || {}) : {};
      const f = {
        code: c, label: def.label || '', type: def.type || '', parent: parent || '',
        required: !!def.required, unique: !!def.unique,
        defaultValue: def.defaultValue, options: optionList(def),
        expression: def.expression || '', hideExpression: def.hideExpression,
        lookup: KR.isObj(def.lookup) ? def.lookup : null,
        reference: KR.isObj(def.referenceTable) ? def.referenceTable : null,
        def: def,
        status: KR.normStatus(iv.status) || 'unsurveyed',
        meaning: iv.meaning || iv.purpose || '', note: iv.note || iv.memo || '', evidence: KR.arr(iv.evidence),
        children: []
      };
      f.isCalc = def.type === 'CALC';
      f.isAutoCalc = !!f.expression && !f.isCalc;
      out.push(f);
      if (def.type === 'SUBTABLE' && KR.isObj(def.fields)) {
        Object.keys(def.fields).forEach(function (k) {
          f.children.push(def.fields[k].code || k);
          push(def.fields[k], k, f.code);
        });
      }
    }
    Object.keys(app.fields || {}).forEach(function (k) { push(app.fields[k], k, ''); });
    return out;
  }

  function mkIssue(app, o) {
    return Object.assign({ app: app.name, appId: app.id, source: 'auto', status: 'check', priority: 'medium', category: 'other', fact: '', question: '', target: '' }, o);
  }

  KR.analyze = function (merged) {
    const apps = merged.apps;
    const byId = {}; apps.forEach(function (a) { if (a.id) byId[a.id] = a; });
    const nameOf = function (id) { return byId[id] ? byId[id].name : null; };
    const relations = [];
    const allIssues = [];

    apps.forEach(function (app) {
      const inv = app.investigation || {};
      const flat = flatFields(app);
      const fmap = {}; flat.forEach(function (f) { fmap[f.code] = f; });
      const codes = flat.map(function (f) { return f.code; });
      const issues = [];

      app.flat = flat; app.fmap = fmap;
      app.display = { id: app.id, name: app.name };

      /* --- 関係 --- */
      const rels = [];
      function rel(o) { const r = Object.assign({ fromId: app.id, fromName: app.name }, o); r.toName = nameOf(r.toId) || (r.toId ? 'アプリID ' + r.toId + '（未読込）' : '(不明)'); r.resolved = !!nameOf(r.toId); rels.push(r); relations.push(r); }
      flat.forEach(function (f) {
        if (f.lookup && f.lookup.relatedApp) {
          const ra = f.lookup.relatedApp;
          const maps = KR.arr(f.lookup.fieldMappings).map(function (m) { return m.relatedField + '→' + m.field; });
          rel({ kind: 'lookup', fromField: f.code, toId: String(ra.app || ''), toCode: ra.code || '',
            detail: 'キー: ' + (f.lookup.relatedKeyField || '?') + ' / コピー: ' + (maps.join(', ') || 'なし') + (f.lookup.filterCond ? ' / 絞込: ' + f.lookup.filterCond : '') });
        }
        if (f.reference && f.reference.relatedApp) {
          const ra = f.reference.relatedApp; const c = f.reference.condition || {};
          rel({ kind: 'reference', fromField: f.code, toId: String(ra.app || ''), toCode: ra.code || '',
            detail: '条件: ' + (c.field || '?') + ' = ' + (c.relatedField || '?') + (f.reference.filterCond ? ' / 絞込: ' + f.reference.filterCond : '') + ' / 表示: ' + KR.arr(f.reference.displayFields).join(', ') });
        }
        if (f.type === 'SUBTABLE') {
          rel({ kind: 'subtable', fromField: f.code, toId: app.id, toCode: '', detail: 'テーブル内フィールド ' + f.children.length + '件: ' + f.children.join(', ') });
        }
      });
      KR.arr(app.actions).forEach(function (a) {
        if (KR.isObj(a.destApp)) {
          rel({ kind: 'action', fromField: a.name || '', toId: String(a.destApp.app || ''), toCode: a.destApp.code || '',
            detail: 'マッピング ' + KR.arr(a.mappings).length + '件' + (a.filterCond ? ' / 条件: ' + a.filterCond : '') });
        }
      });

      /* --- 計算・自動計算 --- */
      app.calcs = flat.filter(function (f) { return f.expression; }).map(function (f) {
        const refs = exprRefs(f.expression, codes.filter(function (c) { return c !== f.code; }));
        const unknown = exprIdentifiers(f.expression).filter(function (t) { return !fmap[t]; });
        return { code: f.code, label: f.label, type: f.type, kind: f.isCalc ? '計算フィールド' : '自動計算（' + (KR.TYPE_LABEL[f.type] || f.type) + '）',
          expression: f.expression, refs: refs, unknown: unknown, parent: f.parent, status: f.status };
      });

      /* --- レイアウト／ビュー使用状況 --- */
      const inLayout = layoutCodes(app.layout);
      const inViews = {};
      KR.arr(app.views).forEach(function (v) { KR.arr(v.fields).forEach(function (c) { inViews[c] = true; }); });
      app.inLayout = inLayout; app.inViews = inViews;

      /* --- 外部URL（JS/CSS） --- */
      app.jsFiles = [];
      if (app.customization) {
        ['desktop', 'mobile'].forEach(function (dev) {
          const d = app.customization[dev]; if (!KR.isObj(d)) return;
          ['js', 'css'].forEach(function (kind) {
            KR.arr(d[kind]).forEach(function (x) {
              const isUrl = x && x.type === 'URL';
              const label = isUrl ? x.url : (x && x.file ? (x.file.name || x.file.fileKey) : String(x && (x.url || x.name) || ''));
              const external = isUrl && !/(^|\.)cybozu(-dev)?\.(com|cn)|kintone(-dev)?\.com/i.test(String(x.url || '')) && /^https?:/i.test(String(x.url || ''));
              app.jsFiles.push({ device: dev === 'desktop' ? 'PC' : 'モバイル', kind: kind.toUpperCase(), type: isUrl ? 'URL' : 'ファイル', label: label, external: external });
            });
          });
        });
      }

      /* --- 統計 --- */
      const typeCount = {};
      flat.forEach(function (f) { typeCount[f.type] = (typeCount[f.type] || 0) + 1; });
      const secKeys = KR.SECTIONS.map(function (s) { return s.key; });
      const retrieved = secKeys.filter(function (k) { return app.sec[k] === 'retrieved'; }).length;
      const surveyed = flat.filter(function (f) { return f.status === 'confirmed' || f.status === 'inferred'; }).length;
      app.stats = {
        fields: flat.length, typeCount: typeCount,
        required: flat.filter(function (f) { return f.required; }).length,
        unique: flat.filter(function (f) { return f.unique; }).length,
        calc: flat.filter(function (f) { return f.isCalc; }).length,
        autoCalc: flat.filter(function (f) { return f.isAutoCalc; }).length,
        lookup: flat.filter(function (f) { return f.lookup; }).length,
        reference: flat.filter(function (f) { return f.reference; }).length,
        subtable: flat.filter(function (f) { return f.type === 'SUBTABLE'; }).length,
        views: KR.arr(app.views).length,
        js: app.jsFiles.filter(function (x) { return x.kind === 'JS'; }).length,
        css: app.jsFiles.filter(function (x) { return x.kind === 'CSS'; }).length,
        plugins: KR.arr(app.plugins).length,
        sectionsRetrieved: retrieved, sectionsTotal: secKeys.length,
        coverage: Math.round(retrieved / secKeys.length * 100),
        meaningDone: surveyed,
        meaningRate: flat.length ? Math.round(surveyed / flat.length * 100) : 0
      };

      /* --- 論点の自動検出 --- */
      KR.SECTIONS.forEach(function (s) {
        const st = app.sec[s.key];
        if (st === 'missing') issues.push(mkIssue(app, { category: 'coverage', priority: s.key === 'fields' ? 'high' : 'medium', status: 'notfetched', target: s.label,
          fact: s.label + ' が入力JSONに含まれていません（未取得。「設定なし」ではありません）', question: '取得対象に含めて再取得できますか。権限不足（APIトークン／管理権限）の可能性はありますか' }));
        if (st === 'error') issues.push(mkIssue(app, { category: 'coverage', priority: 'high', status: 'notfetched', target: s.label,
          fact: s.label + ' の取得でエラー：' + app.secErr[s.key], question: '権限・APIトークンの許可範囲を確認して再取得してください' }));
      });

      const idsReferenced = {};
      rels.forEach(function (r) {
        if (r.kind !== 'subtable' && r.toId && !r.resolved && !idsReferenced[r.toId + r.fromField]) {
          idsReferenced[r.toId + r.fromField] = true;
          issues.push(mkIssue(app, { category: 'relation', priority: 'high', target: r.fromField,
            fact: (r.kind === 'lookup' ? 'ルックアップ' : r.kind === 'reference' ? '関連レコード' : 'アプリアクション') + ' の参照先アプリID ' + r.toId + ' がJSON内に存在しません',
            question: '参照先アプリの設定も取得して読み込んでください' }));
        }
      });
      app.calcs.forEach(function (c) {
        if (c.unknown.length) issues.push(mkIssue(app, { category: 'logic', priority: 'low', target: c.code,
          fact: '計算式の識別子 ' + c.unknown.join(', ') + ' がこのアプリのフィールドに見つかりません（フィールドコード変更・取得漏れの可能性）', question: '式が参照している対象を確認してください' }));
      });
      flat.filter(function (f) { return f.type === 'SUBTABLE' && !f.children.length; }).forEach(function (f) {
        issues.push(mkIssue(app, { category: 'field', priority: 'low', target: f.code, fact: 'テーブル ' + f.code + ' の中のフィールドを確認できません', question: 'フィールド定義の取得内容を確認してください' }));
      });
      if (app.customization && app.jsFiles.length && !KR.arr(inv.customization).length && !inv.customization) {
        issues.push(mkIssue(app, { category: 'customization', priority: 'high', target: 'JS/CSS',
          fact: 'JS/CSSカスタマイズが ' + app.jsFiles.length + '件ありますが、処理概要が未記入です', question: '各ファイルが何を制御しているか（入力制御・計算・外部連携など）を確認してください' }));
      }
      if (KR.arr(app.plugins).length && !KR.isObj(inv.plugins) && !KR.arr(inv.plugins).length) {
        issues.push(mkIssue(app, { category: 'customization', priority: 'medium', target: 'プラグイン', fact: 'プラグイン ' + app.plugins.length + '件の用途が未記入です', question: '各プラグインの用途と代替手段を確認してください' }));
      }
      if (app.process && app.process.enable && !inv.processMeaning) {
        issues.push(mkIssue(app, { category: 'process', priority: 'medium', target: 'プロセス管理', fact: 'プロセス管理が有効ですが、各ステータスの業務上の意味が未記入です', question: '各ステータスが表す業務状態と、遷移の責任者を確認してください' }));
      }
      if (app.jsFiles.some(function (x) { return x.external; }) && !inv.integrations) {
        issues.push(mkIssue(app, { category: 'integration', priority: 'high', target: '外部連携', fact: '外部ドメインのJS/CSS読込があります（' + app.jsFiles.filter(function (x) { return x.external; }).map(function (x) { return x.label; }).join(', ') + '）',
          question: '外部連携の実行主体・認証・エラー時の挙動を確認してください' }));
      }
      if (inv.status === 'inferred' && !KR.arr(inv.evidence).length) {
        issues.push(mkIssue(app, { category: 'evidence', priority: 'low', target: 'アプリ概要', fact: 'アプリの目的が「推定」のまま、証跡がありません', question: 'ヒアリング等で確認してください' }));
      }
      flat.filter(function (f) { return f.status === 'inferred' && !f.evidence.length; }).forEach(function (f) {
        issues.push(mkIssue(app, { category: 'evidence', priority: 'low', target: f.code, fact: 'フィールド ' + f.code + ' の業務上の意味が「推定」のまま、証跡がありません', question: 'ヒアリング等で確認してください' }));
      });
      if (app.sec.layout === 'retrieved' && app.sec.fields === 'retrieved') {
        const blob = JSON.stringify([app.views, app.process, app.appAcl, app.recordAcl, app.fieldAcl, app.actions, app.notifications]);
        const refd = {};
        flat.forEach(function (f) {
          if (f.lookup) { refd[f.lookup.relatedKeyField] = 1; }
          if (f.reference && f.reference.condition) refd[f.reference.condition.field] = 1;
        });
        app.calcs.forEach(function (c) { c.refs.forEach(function (r) { refd[r] = 1; }); });
        flat.forEach(function (f) {
          if (KR.SYSTEM_TYPES.indexOf(f.type) >= 0 || f.type === 'GROUP') return;
          if (inLayout[f.code] || inViews[f.code] || refd[f.code]) return;
          if (blob.indexOf(JSON.stringify(f.code)) >= 0 || blob.indexOf(f.code) >= 0) return;
          issues.push(mkIssue(app, { category: 'field', priority: 'low', target: f.code, fact: 'フィールド ' + f.code + '（' + f.label + '）はレイアウト・一覧・計算・権限等から参照が見つかりません（未使用の可能性）', question: '実際に使われていないか、現場に確認してください' }));
        });
      }

      /* --- 人が記入した論点 --- */
      KR.arr(inv.issues).forEach(function (x) {
        issues.push(mkIssue(app, {
          source: 'manual', category: x.category || 'other', priority: KR.PRIORITY[x.priority] ? x.priority : 'medium',
          status: KR.normStatus(x.status) || 'check', fact: x.fact || '', question: x.question || '', target: x.target || ''
        }));
      });

      app.issues = issues;
      app.stats.issues = issues.length;
      issues.forEach(function (i) { allIssues.push(i); });
    });

    /* --- 全体サマリー --- */
    const sum = { apps: apps.length, fields: 0, subtable: 0, calc: 0, lookup: 0, reference: 0, jsApps: 0, plugins: 0, issues: allIssues.length, issuesHigh: 0, relations: relations.filter(function (r) { return r.kind !== 'subtable'; }).length, unresolved: 0, coverageAvg: 0 };
    apps.forEach(function (a) {
      sum.fields += a.stats.fields; sum.subtable += a.stats.subtable; sum.calc += a.stats.calc + a.stats.autoCalc;
      sum.lookup += a.stats.lookup; sum.reference += a.stats.reference; if (a.stats.js || a.stats.css) sum.jsApps++;
      sum.plugins += a.stats.plugins; sum.coverageAvg += a.stats.coverage;
    });
    sum.coverageAvg = apps.length ? Math.round(sum.coverageAvg / apps.length) : 0;
    sum.issuesHigh = allIssues.filter(function (i) { return i.priority === 'high'; }).length;
    sum.unresolved = relations.filter(function (r) { return r.kind !== 'subtable' && !r.resolved; }).length;

    return { apps: apps, relations: relations, issues: allIssues, summary: sum, env: merged.env || {}, warnings: merged.warnings || [] };
  };
})(typeof window !== 'undefined' ? window : globalThis);
