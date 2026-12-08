# kintone 現行アプリ調査レポート

kintoneの設定JSONを読み込むと、現行アプリの調査レポートを表示する静的Webアプリです（HTML + CSS + JavaScript のみ／サーバー・外部ライブラリ不要）。

## 使い方
1. `index.html` をブラウザで開く（ダブルクリックでOK）
2. JSONファイルをドラッグ＆ドロップ（複数可・同じアプリIDは統合）、または「JSONを開く」「貼り付け」
3. 「サンプルを表示」で動作確認できます（`sample/sample-report.json`）

JSONはブラウザ内だけで処理され、外部へ送信されません。APIトークンは扱いません（取得と表示を分離）。

## 画面
全体サマリー（カード／アプリ別の調査状況／アプリ間のデータ関係図／高優先の論点）と、アプリごとに以下のタブ。

| タブ | 内容 |
|---|---|
| アプリ概要 | 基本情報、取得状況、調査者が記入した目的・記録の単位 |
| フィールド | 1フィールド1行（型・必須・選択肢・計算式・ルックアップ等）。状態・型で絞り込み |
| データ関係 | ルックアップ／関連レコード／アプリアクション／サブテーブル、被参照 |
| 業務ロジック | 計算式（参照フィールド付き）、文字列などの自動計算、ルックアップのコピー対応、関連レコード条件 |
| フォーム | レイアウトのイメージ図（グループ・テーブル含む） |
| 一覧 | ビュー、表示項目、絞込条件、並び順 |
| プロセス管理 | ステータス・作業者・アクション |
| アクセス権 | アプリ／レコード／フィールド |
| JS/CSS・プラグイン | ファイル名・URL・外部ドメイン検出 |
| 外部連携・通知 | アプリアクション、通知、Webhook |
| 論点・要確認 | 自動検出＋調査者記入の論点 |

出力：フィールドCSV／論点CSV／関係CSV（UTF-8 BOM付き）、印刷・PDF保存（A4・全タブ展開）。上部の検索ボックスで表の行を絞り込めます。

## 状態の区別（重要）
| 表示 | 意味 |
|---|---|
| 確認済み | 人が確認した／証跡あり |
| 推定 | 設定から推定、未確認 |
| 要確認 | 確認が必要な論点 |
| 未調査 | 業務上の意味が未記入 |
| **取得できず** | JSONにキーが無い、またはAPIエラー。**「設定なし」ではない** |
| 設定なし | 取得できており、設定が存在しない |

## 入力形式
### A. 推奨：`apps` 配列
```json
{
  "schemaVersion": "1.0",
  "generatedAt": "2026-12-07T18:00:00+09:00",
  "environment": { "name": "調査環境", "domain": "xxx.cybozu.com" },
  "apps": [
    {
      "app": { "appId": "10", "name": "案件管理", "description": "" },
      "settings": {
        "fields":        { "properties": { } },
        "layout":        { "layout": [ ] },
        "views":         { "views": { } },
        "process":       { "enable": true, "states": { }, "actions": [ ] },
        "permissions":   { "app": { "rights": [ ] }, "record": { "rights": [ ] }, "field": { "rights": [ ] } },
        "customization": { "scope": "ALL", "desktop": { "js": [ ], "css": [ ] }, "mobile": { } },
        "plugins":       { "plugins": [ ] },
        "notifications": { "general": { }, "perRecord": { }, "reminder": { } },
        "actions":       { "actions": { } },
        "errors":        { "permissions": "CB_NO02: 権限がありません" }
      },
      "investigation": {
        "purpose": "", "recordUnit": "", "users": [], "status": "inferred",
        "evidence": [ { "type": "hearing", "label": "" } ],
        "processMeaning": "", "customization": [], "plugins": { "<pluginId>": "用途" }, "integrations": "",
        "fields": { "<フィールドコード>": { "status": "confirmed", "meaning": "", "note": "", "evidence": [] } },
        "issues": [ { "category": "logic", "priority": "high", "status": "check", "target": "", "fact": "", "question": "" } ]
      }
    }
  ]
}
```
各セクションの中身は **kintone REST API のレスポンスそのまま**です（`GET /k/v1/app/form/fields.json` → `fields`、`form/layout.json` → `layout`、`app/views.json` → `views`、`app/status.json` → `process`、`app/acl.json`・`record/acl.json`・`field/acl.json` → `permissions.app/record/field`、`app/customize.json` → `customization`、`plugins.json` → `plugins`、`app/notifications/*` → `notifications`、`app/actions.json` → `actions`）。`settings` を使わず、1アプリ分のAPIレスポンスを束ねた形（`{ "app": {...}, "fields": {...}, "layout": {...} ... }`）でも読み込めます。

- **`settings` は機械取得した事実、`investigation` は人が確認・推定した内容**として分けて持ちます。
- `investigation.status` / `fields[].status` には `confirmed` / `inferred` / `check` が使えます（日本語の「確認済み」「推定」「要確認」も可）。

### 自動検出する論点
未取得・取得エラーのセクション／参照先アプリが未読込／計算式内の不明な識別子／JS・CSSあり（処理概要が未記入）／外部ドメインのJS・CSS／プラグインの用途未記入／プロセス管理の意味未記入／「推定」のまま証跡なし／未使用の可能性があるフィールド。

## 構成
```
kintone-report/
├─ index.html
├─ css/  app.css  print.css
├─ js/   util.js loader.js analyzer.js renderer.js export.js app.js sample-data.js
├─ sample/ sample-report.json
└─ README.md
```
- `loader.js`：JSONパース（エラー位置表示）・形式正規化・検証
- `analyzer.js`：関係抽出・計算式解析・統計・論点検出
- `renderer.js`：各タブのHTML生成　　`export.js`：CSV出力
- `sample-data.js`：`file://` で `fetch` できない場合のサンプル埋め込み版

## 制限事項
- JavaScriptのソースは解析しません（ファイル名・URL・外部ドメインのみ）。処理内容は `investigation.customization` に追記してください。
- 「未使用の可能性」は参照が見つからないだけの機械判定です（要ヒアリング）。
- 読み込んだJSONの範囲でのみ被参照を判定します。
