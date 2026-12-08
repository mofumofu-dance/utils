/* util.js - 共通ユーティリティ（グローバル名前空間 KR） */
(function (g) {
  'use strict';
  const KR = (g.KR = g.KR || {});

  KR.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  KR.isObj = function (v) { return v !== null && typeof v === 'object' && !Array.isArray(v); };
  KR.arr = function (v) { return Array.isArray(v) ? v : (v == null ? [] : [v]); };
  KR.has = function (o, k) { return KR.isObj(o) && Object.prototype.hasOwnProperty.call(o, k); };
  /** 別名キーのうち最初に存在するものを返す。{found, key, value} */
  KR.pick = function (o, keys) {
    if (!KR.isObj(o)) return { found: false };
    for (let i = 0; i < keys.length; i++) {
      if (KR.has(o, keys[i])) return { found: true, key: keys[i], value: o[keys[i]] };
    }
    return { found: false };
  };
  KR.regexEscape = function (s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); };

  /* ---- 状態（事実／推定／要確認…） ---- */
  KR.STATUS = {
    confirmed:  { label: '確認済み',   cls: 'st-confirmed',  help: '人が確認した、または証跡がある' },
    inferred:   { label: '推定',       cls: 'st-inferred',   help: '設定から推定したが未確認' },
    check:      { label: '要確認',     cls: 'st-check',      help: '確認が必要な論点' },
    unsurveyed: { label: '未調査',     cls: 'st-unsurveyed', help: '業務上の意味をまだ記入していない' },
    notfetched: { label: '取得できず', cls: 'st-notfetched', help: 'API取得に失敗／権限不足の可能性。「設定なし」ではない' },
    none:       { label: '設定なし',   cls: 'st-none',       help: '取得できており、設定が存在しない' }
  };
  KR.normStatus = function (s) {
    if (!s) return null;
    const t = String(s).trim().toLowerCase();
    const map = {
      confirmed: 'confirmed', '確認済み': 'confirmed', '確認済': 'confirmed', fact: 'confirmed', '事実': 'confirmed',
      inferred: 'inferred', '推定': 'inferred', hypothesis: 'inferred', '仮説': 'inferred',
      check: 'check', 'needs-check': 'check', needscheck: 'check', open: 'check', '要確認': 'check',
      unsurveyed: 'unsurveyed', '未調査': 'unsurveyed',
      notfetched: 'notfetched', 'not-fetched': 'notfetched', '取得できず': 'notfetched',
      none: 'none', '設定なし': 'none'
    };
    return map[t] || map[String(s).trim()] || null;
  };
  KR.badge = function (st) {
    const d = KR.STATUS[st] || KR.STATUS.unsurveyed;
    return '<span class="badge ' + d.cls + '" title="' + KR.esc(d.help) + '">' + d.label + '</span>';
  };
  KR.PRIORITY = { high: '高', medium: '中', low: '低' };
  KR.prioBadge = function (p) {
    const k = KR.PRIORITY[p] ? p : 'medium';
    return '<span class="prio prio-' + k + '">' + KR.PRIORITY[k] + '</span>';
  };

  /* ---- フィールド型 ---- */
  KR.TYPE_LABEL = {
    SINGLE_LINE_TEXT: '文字列（1行）', MULTI_LINE_TEXT: '文字列（複数行）', RICH_TEXT: 'リッチエディター',
    NUMBER: '数値', CALC: '計算', RADIO_BUTTON: 'ラジオボタン', CHECK_BOX: 'チェックボックス',
    MULTI_SELECT: '複数選択', DROP_DOWN: 'ドロップダウン', DATE: '日付', TIME: '時刻', DATETIME: '日時',
    LINK: 'リンク', FILE: '添付ファイル', USER_SELECT: 'ユーザー選択', ORGANIZATION_SELECT: '組織選択',
    GROUP_SELECT: 'グループ選択', SUBTABLE: 'テーブル', GROUP: 'グループ', REFERENCE_TABLE: '関連レコード一覧',
    LABEL: 'ラベル', SPACER: 'スペース', HR: '罫線', RECORD_NUMBER: 'レコード番号', CREATOR: '作成者',
    MODIFIER: '更新者', CREATED_TIME: '作成日時', UPDATED_TIME: '更新日時', STATUS: 'ステータス',
    STATUS_ASSIGNEE: '作業者', CATEGORY: 'カテゴリー', ID: 'レコードID', REVISION: 'リビジョン'
  };
  KR.SYSTEM_TYPES = ['RECORD_NUMBER', 'CREATOR', 'MODIFIER', 'CREATED_TIME', 'UPDATED_TIME', 'STATUS', 'STATUS_ASSIGNEE', 'CATEGORY', 'ID', 'REVISION'];
  KR.typeLabel = function (t) { return KR.TYPE_LABEL[t] ? KR.TYPE_LABEL[t] + ' (' + t + ')' : (t || '(不明)'); };

  KR.ENTITY_LABEL = { USER: 'ユーザー', GROUP: 'グループ', ORGANIZATION: '組織', FIELD_ENTITY: 'フィールド指定', CREATOR: '作成者' };
  KR.entityText = function (e) {
    if (!KR.isObj(e)) return '';
    const ent = KR.isObj(e.entity) ? e.entity : e;
    const t = KR.ENTITY_LABEL[ent.type] || ent.type || '?';
    return t + ':' + (ent.code == null ? '' : ent.code) + (e.includeSubs ? '（下位含む）' : '');
  };

  /** 値を短い文字列に */
  KR.short = function (v, n) {
    n = n || 80;
    let s = typeof v === 'string' ? v : JSON.stringify(v);
    if (s == null) return '';
    return s.length > n ? s.slice(0, n) + '…' : s;
  };

  /** 汎用：任意JSONを入れ子の details ツリーにする（未知の設定の表示用） */
  KR.jsonTree = function (v, depth) {
    depth = depth || 0;
    if (v === null || v === undefined) return '<span class="muted">null</span>';
    if (typeof v !== 'object') return '<span class="jv">' + KR.esc(String(v)) + '</span>';
    const entries = Array.isArray(v) ? v.map(function (x, i) { return [i, x]; }) : Object.keys(v).map(function (k) { return [k, v[k]]; });
    if (!entries.length) return '<span class="muted">' + (Array.isArray(v) ? '[]（空）' : '{}（空）') + '</span>';
    return '<ul class="jt">' + entries.map(function (e) {
      const val = e[1];
      if (val !== null && typeof val === 'object' && Object.keys(val).length) {
        return '<li><details' + (depth < 1 ? ' open' : '') + '><summary>' + KR.esc(e[0]) + '</summary>' + KR.jsonTree(val, depth + 1) + '</details></li>';
      }
      return '<li><span class="jk">' + KR.esc(e[0]) + '</span>: ' + KR.jsonTree(val, depth + 1) + '</li>';
    }).join('') + '</ul>';
  };
})(typeof window !== 'undefined' ? window : globalThis);
