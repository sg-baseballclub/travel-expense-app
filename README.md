# 野球部 旅費申請・会計システム（Cloudflare Workers + D1 版）

Google Apps Script + スプレッドシートから移行した構成です。
APIはCloudflare Workers、データベースはD1 (SQLite)、画面はGitHub Pagesで配信します。

## フォルダ構成

```
travel-expense-app/
├── index.html            旅費申請入力
├── list.html             旅費申請一覧
├── trips.html            旅行一覧（年度プルダウン付き）
├── members.html          部員一覧（年度管理の対象外）
├── member-add/edit.html  部員の追加・編集
├── trip-add/edit.html    旅行の追加・編集（年度フィールド付き）
├── manual.html           操作マニュアル
├── css/
│   ├── style.css         旅費システム共通スタイル
│   └── accounting.css    会計UI用スタイル（ルートにも同名あり・予備）
├── js/                   旅費申請システム
│   ├── config.js         ★接続先URL（API_BASE_URL）をここで管理
│   ├── api.js            通信（apiGet / apiPost）
│   ├── common.js         共通処理（★年度判定 calcFiscalYear はここ）
│   ├── index.js          申請入力（年度自動判定・旅行はその年度のみ選択可）
│   ├── list.js           申請一覧（開くと今年度を初期選択）
│   ├── trips.js          旅行一覧（マスタの年度で絞り込み・年度列付き）
│   ├── members.js        部員一覧
│   ├── member-add.js / member-edit.js
│   ├── trip-add.js / trip-edit.js
│   └── accounting.js     旅費画面から会計データを参照する部分
│                         （APP_CONFIG.apiBaseUrl を Workers URL に設定済み）
├── accounting-ui/        会計システム（伝票・科目・予算・決算）
│   ├── index.html
│   ├── js/accounting.js  会計UI本体（APP_CONFIG.apiBaseUrl を Workers URL に設定済み）
│   ├── css/accounting.css
│   └── templates/        CSV取込の雛形
└── gas-backend/
    └── Code.gs           ★PDF出力専用に残している旧GAS
                          （予算書・決算書・受領証PDFは当面これを使用）
```

★ = 重要な設定ファイル

## 接続先（API）

- **本番**: `https://accounting-api.orangenote604.workers.dev`（Cloudflare Workers + D1）
- URLを変えるときは次の3箇所を同じ値に更新する:
  1. `js/config.js` の `API_BASE_URL`
  2. `js/accounting.js` の `APP_CONFIG.apiBaseUrl`
  3. `accounting-ui/js/accounting.js` の `APP_CONFIG.apiBaseUrl`

## 年度ルール（両システム共通）

- 1年度 = **10月1日 〜 翌年9月30日**、開始年を年度名にする
- 例：2026年12月7日の申請 → **2026年度**、2026年4月18日 → **2025年度**
- 判定は画面側 `js/common.js` の `calcFiscalYear` と、サーバー側（Workers）の両方で同一
- 旅行の年度は旅行マスタ自身の `fiscal_year` で管理（trip-add/edit で設定）
- 部員一覧のみ年度管理の対象外

## PDF出力について

予算書PDF・決算書・CSV出力・受領証PDFは Workers 未対応のため、
`gas-backend/Code.gs` を貼り付けた Apps Script を「デプロイを管理 → 新バージョン」で
更新して使用してください。フロントは旧URLが設定されている場合のみGASを呼びます。

## 変更履歴（2026-12-07）

- スプレッドシート → D1 へ移行（支出110・収入69・科目15・予算28・旅費10・部員34）
- 旅費システムに年度管理を導入（旅行マスタに年度を持たせる）
- 過去データの年度ラベルを新ルールで付け直し
- 部員一覧の並び替えを修正（書き込み実行漏れ）
- 整理：`common-js-fixed.js`（ZIPから直接置いた余分物）と
  ルート直下の `accounting-ui-accounting.js` / `travel-accounting.js`
  （実体は js/ と accounting-ui/js/ にあるため削除）を除去

## 変更履歴（2026-12-07 続き）

- GAS廃止: 予算書・決算書・受領証PDFをブラウザ側生成（js/pdf-print.js）に全面切替
- gas-backend/Code.gs を削除（Apps Script は不要に）
- accounting-ui/index.html に pdf-print.js 読み込みを追加（PdfPrint is not defined 対策）
- listBudgetRows を科目一覧基準に変更（予算未登録科目も0円で決算書に掲載）
- 受領証PDFを元の受領証出力シートと同じレイアウトに再現（A4横・13列・運転者別合計）
