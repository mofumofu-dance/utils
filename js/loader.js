/* loader.js - JSON読込・形式正規化・検証
 * 対応する入力:
 *   A) { apps: [ { app:{id,name}, settings:{fields,layout,views,process,permissions,plugins,customization,notifications,actions}, investigation:{...} } ] }
 *   B) 1アプリ分の kintone REST API レスポンスを束ねたオブジェクト（fields / layout / views / process ... のキー）
 *   C) 上記の配列、または複数ファイル（アプリIDで統合）
 * 取得できなかったセクションは「取得できず」、空で取得できたものは「設定なし」として区別する。
 */
(function (g) {
  'use strict';
  const KR = g.KR;

  /* セクション別名（キーが存在すれば「取得済み」、無ければ「未取得」と扱う） */
  const ALIAS = {
    fields:        ['fields', 'form_fields', 'formFields', 'properties'],
    layout:        ['layout', 'form_layout', 'formLayout'],
    views:         ['views', 'app_views', 'appViews'],
    process:       ['process', 'processManagement', 'process_management', 'status'],
    permissions:   ['permissions', 'acl'],
    appAcl:        ['appAcl', 'app_acl', 'appRights'],
    recordAcl:     ['recordAcl', 'record_acl', 'recordRights'],
    fieldAcl:      ['fieldAcl', 'field_acl', 'fieldRights'],
    plugins:       ['plugins'],
    customization: ['customization', 'customize', 'customizations'],
    notifications: ['notifications', 'notification'],
    actions:       ['actions', 'appActions', 'app_actions'],
    webhooks:      ['webhooks', 'webhook']
  };
  KR.SECTIONS = [
    { key: 'fields', label: 'フィールド' }, { key: 'layout', label: 'フォームレイアウト' },
    { key: 'views', label: '一覧（ビュー）' }, { key: 'process', label: 'プロセス管理' },
    { key: 'appAcl', label: 'アプリのアクセス権' }, { key: 'recordAcl', label: 'レコードのアクセス権' },
    { key: 'fieldAcl', label: 'フィールドのアクセス権' }, { key: 'customization', label: 'JavaScript/CSS' },
    { key: 'plugins', label: 'プラグイン' }, { key: 'notifications', label: '通知' },
    { key: 'actions', label: 'アプリアクション' }
  ];

  /* ---------- JSONパース（エラー位置つき） ---------- */
  KR.parseJsonText = function (text, filename) {
    if (text && text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
    try {
      return { ok: true, data: JSON.parse(text), filename: filename };
    } catch (e) {
      let msg = e.message || String(e);
      let where = '';
      const m = /position (\d+)/i.exec(msg);
      if (m) {
        const pos = +m[1];
        const upto = text.slice(0, pos);
        const line = upto.split('\n').length;
        const col = pos - upto.lastIndexOf('\n');
        const ctx = text.slice(Math.max(0, pos - 30), pos + 30).replace(/\s+/g, ' ');
        where = line + '行目 ' + col + '文字目付近: …' + ctx + '…';
      }
      return { ok: false, filename: filename, error: 'JSONとして読み込めませんでした', detail: msg, where: where };
    }
  };

  /* ---------- 内部ヘルパー ---------- */
  function getSection(containers, names) {
    for (let i = 0; i < containers.length; i++) {
      const r = KR.pick(containers[i], names);
      if (r.found) return r;
    }
    return { found: false };
  }
  function errorOf(containers, key) {
    for (let i = 0; i < containers.length; i++) {
      const c = containers[i];
      if (!KR.isObj(c)) continue;
      const errs = c.errors || c._errors || c.fetchErrors;
      if (KR.isObj(errs) && !errs[key] && /^(appAcl|recordAcl|fieldAcl)$/.test(key) && errs.permissions) return String(errs.permissions);
      if (KR.isObj(errs) && errs[key]) return String(KR.isObj(errs[key]) ? (errs[key].message || JSON.stringify(errs[key])) : errs[key]);
    }
    return null;
  }
  function isErrValue(v) {
    return KR.isObj(v) && (v._error || v.__error || (v.code && v.message && v.id && Object.keys(v).length <= 4 && /^(CB_|GAIA_|CB|GAIA)/.test(String(v.code))));
  }
  function toFieldMap(v) {
    if (Array.isArray(v)) { const m = {}; v.forEach(function (f) { if (f && f.code) m[f.code] = f; }); return m; }
    if (KR.isObj(v)) {
      if (KR.isObj(v.properties)) return v.properties;
      if (KR.isObj(v.fields) && !v.type) return v.fields;
      return v;
    }
    return {};
  }
  function toLayout(v) {
    if (Array.isArray(v)) return v;
    if (KR.isObj(v) && Array.isArray(v.layout)) return v.layout;
    return [];
  }
  function toViews(v) {
    let src = v;
    if (KR.isObj(v) && KR.isObj(v.views)) src = v.views;
    const out = [];
    if (Array.isArray(src)) src.forEach(function (x, i) { out.push(Object.assign({ name: x && x.name || ('view' + i) }, x)); });
    else if (KR.isObj(src)) Object.keys(src).forEach(function (k) { const x = src[k] || {}; out.push(Object.assign({ name: k }, x)); });
    out.sort(function (a, b) { return (+a.index || 0) - (+b.index || 0); });
    return out;
  }
  function toRights(v) {
    if (Array.isArray(v)) return v;
    if (KR.isObj(v) && Array.isArray(v.rights)) return v.rights;
    return [];
  }
  function toPlugins(v) {
    if (Array.isArray(v)) return v;
    if (KR.isObj(v) && Array.isArray(v.plugins)) return v.plugins;
    return [];
  }
  function toActions(v) {
    let src = v;
    if (KR.isObj(v) && KR.isObj(v.actions)) src = v.actions;
    if (Array.isArray(src)) return src;
    if (KR.isObj(src)) return Object.keys(src).map(function (k) { return Object.assign({ name: k }, src[k]); });
    return [];
  }

  /* ---------- 1アプリの正規化 ---------- */
  function normalizeApp(raw, fallbackName) {
    const st = KR.isObj(raw.settings) ? raw.settings : raw;
    const cont = [st, raw];
    const infoRaw = raw.app || raw.info || raw.appInfo || st.app || st.info || {};
    const info = KR.isObj(infoRaw) ? infoRaw : {};
    const id = String(info.appId || info.id || raw.appId || raw.id || st.appId || '') || '';
    const name = info.name || raw.name || fallbackName || (id ? 'アプリ' + id : '(名称不明)');

    const app = {
      id: id, name: name, info: info,
      investigation: KR.isObj(raw.investigation) ? raw.investigation : (KR.isObj(st.investigation) ? st.investigation : {}),
      sec: {},      // key -> 'retrieved' | 'missing' | 'error'
      secErr: {},   // key -> message
      fields: {}, layout: [], views: [], process: null,
      appAcl: [], recordAcl: [], fieldAcl: [],
      plugins: [], customization: null, notifications: null, actions: [], webhooks: null
    };

    function mark(key, found, value) {
      const em = errorOf(cont, key);
      if (em || (found && isErrValue(value))) {
        app.sec[key] = 'error';
        app.secErr[key] = em || (value._error || value.__error || value.message || 'APIエラー');
        return false;
      }
      app.sec[key] = found ? 'retrieved' : 'missing';
      return found;
    }

    let r;
    r = getSection(cont, ALIAS.fields);   if (mark('fields', r.found, r.value)) app.fields = toFieldMap(r.value);
    r = getSection(cont, ALIAS.layout);   if (mark('layout', r.found, r.value)) app.layout = toLayout(r.value);
    r = getSection(cont, ALIAS.views);    if (mark('views', r.found, r.value)) app.views = toViews(r.value);
    r = getSection(cont, ALIAS.process);
    if (r.found && r.key === 'status' && !(KR.isObj(r.value) && ('states' in r.value || 'enable' in r.value || 'actions' in r.value))) r = { found: false };
    if (mark('process', r.found, r.value)) app.process = KR.isObj(r.value) ? r.value : { enable: false };

    // 権限：permissions:{app,record,field} または個別キー
    const perm = getSection(cont, ALIAS.permissions);
    const P = perm.found && KR.isObj(perm.value) ? perm.value : {};
    [['appAcl', 'app'], ['recordAcl', 'record'], ['fieldAcl', 'field']].forEach(function (p) {
      let rr = getSection(cont, ALIAS[p[0]]);
      if (!rr.found && KR.has(P, p[1])) rr = { found: true, value: P[p[1]] };
      if (mark(p[0], rr.found, rr.value)) app[p[0]] = toRights(rr.value);
    });

    r = getSection(cont, ALIAS.customization); if (mark('customization', r.found, r.value)) app.customization = KR.isObj(r.value) ? r.value : {};
    r = getSection(cont, ALIAS.plugins);       if (mark('plugins', r.found, r.value)) app.plugins = toPlugins(r.value);
    r = getSection(cont, ALIAS.notifications); if (mark('notifications', r.found, r.value)) app.notifications = KR.isObj(r.value) ? r.value : {};
    r = getSection(cont, ALIAS.actions);       if (mark('actions', r.found, r.value)) app.actions = toActions(r.value);
    r = getSection(cont, ALIAS.webhooks);      if (r.found) app.webhooks = r.value;

    return app;
  }

  function looksLikeApp(o) {
    if (!KR.isObj(o)) return false;
    const st = KR.isObj(o.settings) ? o.settings : o;
    const all = [].concat(ALIAS.fields, ALIAS.layout, ALIAS.views, ALIAS.process, ALIAS.permissions, ALIAS.appAcl,
      ALIAS.plugins, ALIAS.customization, ALIAS.notifications, ALIAS.actions);
    return all.some(function (k) { return KR.has(st, k) || KR.has(o, k); }) || KR.has(o, 'app') || KR.has(o, 'investigation');
  }

  /* ---------- 入力全体の正規化 ---------- */
  KR.normalizeInput = function (data, filename) {
    const warnings = [];
    let rawApps = [];
    let env = {};
    if (Array.isArray(data)) rawApps = data;
    else if (KR.isObj(data)) {
      env = { schemaVersion: data.schemaVersion, generatedAt: data.generatedAt, environment: data.environment };
      if (Array.isArray(data.apps)) rawApps = data.apps;
      else if (KR.isObj(data.apps)) rawApps = Object.keys(data.apps).map(function (k) { return Object.assign({ _key: k }, data.apps[k]); });
      else if (looksLikeApp(data)) rawApps = [data];
    }
    const apps = [];
    rawApps.forEach(function (ra, i) {
      if (!looksLikeApp(ra)) { warnings.push('apps[' + i + '] は kintone の設定情報として認識できないためスキップしました'); return; }
      const a = normalizeApp(ra, ra._key ? 'アプリ' + ra._key : (filename ? filename.replace(/\.json$/i, '') : null));
      if (!a.id && ra._key) a.id = String(ra._key);
      a.sourceFile = filename || '';
      apps.push(a);
    });
    return { apps: apps, env: env, warnings: warnings, filename: filename };
  };

  /** 検証。致命的エラーは {ok:false}、軽微な問題は warnings */
  KR.validateNormalized = function (n) {
    if (!n.apps.length) {
      return {
        ok: false, error: 'kintoneの設定情報として認識できるデータが見つかりませんでした',
        detail: '次のいずれかのキーを持つオブジェクトを期待します：apps / fields / layout / views / process / permissions / plugins / customization など。',
        where: ''
      };
    }
    return { ok: true, warnings: n.warnings };
  };

  /** 複数ファイル・複数読込をアプリIDで統合 */
  KR.mergeInputs = function (list) {
    const apps = []; const byId = {}; const warnings = []; let env = {};
    list.forEach(function (n) {
      env = Object.assign(env, n.env || {});
      (n.warnings || []).forEach(function (w) { warnings.push((n.filename ? n.filename + ': ' : '') + w); });
      n.apps.forEach(function (a) {
        if (a.id && byId[a.id]) {
          const t = byId[a.id];
          warnings.push('アプリID ' + a.id + '（' + a.name + '）が複数ファイルにあります。後から読み込んだ内容で不足セクションを補完しました');
          Object.keys(a.sec).forEach(function (k) {
            if (a.sec[k] === 'retrieved' && t.sec[k] !== 'retrieved') {
              t.sec[k] = 'retrieved'; t[k] = a[k]; delete t.secErr[k];
            }
          });
          if (Object.keys(a.investigation || {}).length) t.investigation = Object.assign({}, t.investigation, a.investigation);
        } else {
          apps.push(a); if (a.id) byId[a.id] = a;
        }
      });
    });
    return { apps: apps, env: env, warnings: warnings };
  };
})(typeof window !== 'undefined' ? window : globalThis);
