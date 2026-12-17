# 請求書チェック：請求書と契約書を読み取り、発注と照合する例

**請求書を読んで、照合して、例外だけを人が見る。**

経理の買掛金担当が毎月行う請求書の確認を、Snowflake の中で進める業務アプリの例です。届いた PDF を `AI_CLASSIFY` で仕分け、`AI_EXTRACT` で項目・明細の表・値の位置を読み取り、発注・検収・取引先マスタ・契約と Snowflake Scripting の手続き `AP.RUN_CHECKS()` で照合します。架空の会社「サンプル工業株式会社」に届いた書類 39 通（請求書 37・見積書 1・納品書 1）と契約書 10 件で、30 枚が照合OK、7 枚が例外になります。

- **パックの説明ページ**: https://sfc-gh-hwatari.github.io/sfguide-invoice-check/
- **ブラウザで試す（アカウント不要）**: https://sfc-gh-hwatari.github.io/sfguide-invoice-check/try/
- **Live 版の手順**: [Live 版（Snowflake 上で動かす）](#live-版snowflake-上で動かす)

![請求書の画面。かさね梱包資材の請求書（¥481,800・要確認）に読み取り位置の枠と、契約単価 1,200 円に対して請求 1,250 円の指摘、【サンプル】の確認メールの下書き](docs/images/invoice-price.jpg)

> **合成データ・説明用のロジックです。** 取引先・請求書・契約書・金額・口座は、すべてスクリプトで作った架空のものです。適格請求書発行事業者の登録番号も実在しない番号（`T99` で始まる）で、国税庁の公表サイトとは照合していません。実在の企業・人物とは関係ありません。取引先へのメールの送信や、会計・銀行のシステムとの接続はしません。Snowflake の公式製品ではなく、Snowflake サポートの対象外です。
>
> **サンプル版の AI の出力はサンプルです。** 書類の仕分け（`AI_CLASSIFY`）と読み取り（`AI_EXTRACT`）の結果、確認メール・報告メモの下書き（`AI_COMPLETE`）は、Live 版で一度実行した結果を記録したものです。下書きには「【サンプル】」と表示します。サンプル版の中で新しく生成することはありません。

## 画面（7 画面）

| 画面 | 中身 | Live 版で使う Snowflake の機能 |
| --- | --- | --- |
| 受領一覧 `/` | 受領した書類（種別・請求元・金額・支払予定・照合の結果・状態）、状態ごとの件数と金額、絞り込み | `AI_CLASSIFY`（ファイル入力。プレビュー）、ビュー `AP.V_DOC_STATUS` |
| 請求書 `/invoices/[id]/` | 書類の画像と読み取り位置の枠、照合の結果と根拠、判断（承認・保留・差し戻し）、読み取った項目の修正、明細と 3-way 照合（請求・発注・検収・契約単価）、仕訳案、確認の下書き | `AI_EXTRACT`（`citation` はプレビュー、`scores`）、`AP.RUN_CHECKS()`、`AP.V_LINE_MATCH`・`AP.V_JOURNAL`、`AI_COMPLETE`、`AP.DECISIONS`（MERGE）・`AP.CORRECTIONS`（INSERT） |
| 例外 `/exceptions/` | 指摘を種類ごと（振込先・二重請求・単価・数量・登録番号・税率区分・検収）にまとめ、次の対応と影響額 | `AP.CHECK_RESULTS` |
| 契約書 `/contracts/` | 契約の一覧、これから 180 日の期限（解約予告・自動更新・期間満了・価格改定）のタイムライン | `AI_EXTRACT`（条項）、`AP.V_CONTRACTS` |
| 契約の詳細 `/contracts/[id]/` | 契約書の画像と条項の位置、期限、読み取った条項、料金表と今月の請求の単価 | `AI_EXTRACT`（条項・料金表・`citation`）、`AP.CONTRACT_PRICES` |
| 支払予定 `/payments/` | 支払日（12/25・1/10）ごとの承認済・承認待ち・止めている金額 | `AP.V_DOC_STATUS` |
| 取引先 `/vendors/` | 取引先マスタ（登録番号・振込先の下 4 桁・支払条件）、11 月分の請求、確認中の指摘 | `AP.VENDORS` |

ログインの画面はありません。画面の利用者は架空の「経理課 佐藤」です（判断と修正の記録に入ります）。

## サンプル版を手元で動かす

Node.js 22 以降が必要です。Snowflake アカウントは使いません。

```bash
git clone https://github.com/sfc-gh-hwatari/sfguide-invoice-check
cd sfguide-invoice-check/invoice-check
npm ci
npm run dev:sample   # http://localhost:3414/sfguide-invoice-check/try/
```

GitHub Pages 用の静的ビルドを作り直すときは、`invoice-check/` で `npm run build:try` を実行します。結果は `docs/try/` と `docs/404.html` に出力されます。GitHub Pages と同じ配信（404 の扱いを含む）で確かめるには、リポジトリ直下で `node tools/serve-pages.mjs docs sfguide-invoice-check 4414` を実行して http://localhost:4414/sfguide-invoice-check/try/ を開きます。

検査とスクリーンショットは `tools/` にあります（Playwright）。

```bash
cd tools && npm install
node smoke.mjs                 # 全画面を開いて、エラーがないこと（all screens clean）
node deeplink.mjs              # 奥の画面の URL を直接開けること
node capture-screenshots.mjs   # docs/images/*.jpg（1440×900）
node facts.mjs                 # 説明ページと README に書いた数字
```

## サンプル版のしくみ

- **同じ画面のコード**: 画面（`components/*-view.tsx`）は Live 版とサンプル版で同じです。サンプル版のビルドは `app/**/page.sample.tsx` を入口にし（`next.config.mjs` の `pageExtensions`）、API ルート（`app/api/**/route.ts`）は含めません。請求書と契約の詳細は、記録した ID ごとに HTML を書き出します（`generateStaticParams`）
- **API はブラウザで答える**: `lib/sample/install.ts` が同じオリジンの `/api/*` への `fetch` を受け取り、`lib/sample/api.ts` が答えます。中身は、Live 版の API の応答を `npm run record`（`scripts/record-snapshot.mjs`。記録に自分のユーザー名が残らないよう `RECORD_REDACT_USER=<自分のユーザー名>` を付ける）で一度記録した `lib/sample/snapshot.json`（約 410 KB。書類 39・契約 10・下書き 16）です
- **書き込み**: 承認・保留・差し戻しと読み取り値の修正は、ブラウザのメモリ上の状態だけを変えます（再読み込みで戻ります）。Live 版では修正のたびに照合をやり直しますが、サンプル版では表示だけが変わります
- **AI の下書き**: 指摘ごと・宛先ごと（取引先・課長）の 16 件を Live 版で一度作って記録し、先頭に「【サンプル】」を付けて返します。少し待たせて、作っている途中の表示を見せます
- **書類の画像**: 各ページを WebP にして `public/docs/` に置いています（`data/make-docs.mjs` が PDF と同時に作ります）

データの作り方・シード・仕込んだ筋書きは [data/README.md](data/README.md) にあります。しくみの全体と指標の定義は [BUILD-GUIDE.md](BUILD-GUIDE.md) にあります。

## Live 版（Snowflake 上で動かす）

2026年12月に、SE のデモ用アカウント（AWS 東京）で、`sql/00`〜`06` のセットアップ、アプリの実行（`INVOICE_CHECK_APP_ROLE` で接続した `next dev`）、AI の下書き・判断・修正の操作、App Runtime へのデプロイ（`RUNNING` まで）、`sql/cleanup.sql` での撤去までを確かめました。

### 前提条件

- アカウント: Cortex AI Functions と Snowflake App Runtime が使えるアカウント（確かめたのは AWS 東京リージョン）。`AI_EXTRACT` の `citation`（プレビュー）は[クロスリージョン推論](https://docs.snowflake.com/ja/user-guide/snowflake-cortex/cross-region-inference)の有効化（`CORTEX_ENABLED_CROSS_REGION`）が必要です。`AI_CLASSIFY` の書類入力（プレビュー）も、リージョンによってはクロスリージョン推論で動きます
- ロール: `sql/00_setup.sql` は USERADMIN・SYSADMIN・ACCOUNTADMIN を使います（AI 関数の権限とモデルのロールの付与に ACCOUNTADMIN が要ります）。`01`〜`06` とデプロイはアプリのロール `INVOICE_CHECK_APP_ROLE` で動きます
- App Runtime: Snowflake App Runtime と Serverless のコンピュートが使えること（`app.yml` は `compute_resource: SERVERLESS`）
- ツール: Snowflake CLI 3.30 以上（Serverless のデプロイ。確かめたのは 3.33.0）、Node.js 22 以上
- 確かめた版: Next.js 16.5、React 19、`@snowflake/sar-sdk` 0.1.0、`snowflake-sdk` 3（2026年12月）
- プレビューの機能: `AI_EXTRACT` の `citation`、`AI_CLASSIFY` の書類（ファイル）入力。どちらもプレビューの機能です。App Runtime の Serverless のコンピュートもプレビューです

### 手順

リポジトリ直下で、上から順に実行します（`02_load.sql` の `PUT` は、リポジトリ直下からの相対パスでファイルを読みます）。

```bash
# 1. ロール・DB・ウェアハウス・権限（USERADMIN / SYSADMIN / ACCOUNTADMIN）
snow sql -c <接続名> -f sql/00_setup.sql
# 2. ステージ（SNOWFLAKE_SSE・ディレクトリテーブル）とテーブル
snow sql -c <接続名> -f sql/01_schema.sql
# 3. CSV の読み込みと PDF 49 通のアップロード
snow sql -c <接続名> -f sql/02_load.sql
# 4. 書類の仕分け（AI_CLASSIFY。39 通で 1 分ほど）
snow sql -c <接続名> -f sql/03_classify.sql
# 5. 請求書の読み取り（AI_EXTRACT。37 枚で 1 分ほど）。最後に印字した値との一致を項目ごとに出します
snow sql -c <接続名> -f sql/04_extract.sql
# 6. 契約書の条項の読み取り（AI_EXTRACT）と期限の計算
snow sql -c <接続名> -f sql/05_contracts.sql
# 7. 照合の手続き AP.RUN_CHECKS() とビュー
snow sql -c <接続名> -f sql/06_checks.sql
# 8. デプロイ（アプリのロールで）
cd invoice-check
snow app deploy -c <接続名> --role INVOICE_CHECK_APP_ROLE
# 9. 開ける人を決める
snow sql -c <接続名> --role INVOICE_CHECK_APP_ROLE -q "GRANT USAGE ON APPLICATION SERVICE INVOICE_CHECK_DB.APP.INVOICE_CHECK_APP TO ROLE INVOICE_CHECK_VIEWER"
```

手元で Live 版の画面を動かすときは、`invoice-check/` で次のように起動します（SnowCLI の接続を使います）。

```bash
SNOWFLAKE_CONNECTION_NAME=<接続名> SNOWFLAKE_ROLE=INVOICE_CHECK_APP_ROLE SNOWFLAKE_WAREHOUSE=INVOICE_CHECK_WH npm run dev   # http://localhost:3514/
```

### 作られるオブジェクト

| 種類 | 名前 | 作るもの |
| --- | --- | --- |
| ロール | `INVOICE_CHECK_APP_ROLE`（データの所有者・アプリの実行）、`INVOICE_CHECK_VIEWER`（アプリを開く人） | `sql/00_setup.sql` |
| データベース・スキーマ | `INVOICE_CHECK_DB`（`DOCS`・`AP`・`APP`） | `sql/00_setup.sql` |
| ウェアハウス | `INVOICE_CHECK_WH`（XSMALL、60 秒で自動停止、作成時は停止） | `sql/00_setup.sql` |
| ステージ | `DOCS.INBOX`・`DOCS.CONTRACTS`（`SNOWFLAKE_SSE`、ディレクトリテーブルあり）、`AP.LOAD`（CSV） | `sql/01_schema.sql` |
| テーブル | マスタ（`AP.VENDORS`・`ITEMS`・`PURCHASE_ORDERS`・`PO_LINES`・`RECEIPTS`・`CONTRACTS`）、`DOCS.INBOX_REGISTER`・`DOC_PAGES`・`DOC_TYPES`、読み取り（`AP.INVOICE_EXTRACTS_RAW`・`INVOICE_EXTRACTS`・`INVOICE_LINES`・`INVOICE_CITATIONS`・`CONTRACT_*`）、`AP.CHECK_RESULTS`、`AP.DECISIONS`・`AP.CORRECTIONS` | `sql/01`〜`06` |
| ビュー・関数・手続き | `AP.V_DOC_STATUS`・`V_INVOICES`・`V_LINES`・`V_LINE_MATCH`・`V_JOURNAL`・`V_CONTRACTS` ほか、`AP.CLEAN`・`TO_AMOUNT`・`TO_RATE`・`NORM`、`AP.RUN_CHECKS()` | `sql/04`〜`06` |
| App Runtime のアプリ | `INVOICE_CHECK_DB.APP.INVOICE_CHECK_APP` と、そのコードのステージ・成果物のリポジトリ | `snow app deploy` |

### 最小権限

アプリは所有者の権限で動き、すべての問い合わせが `INVOICE_CHECK_APP_ROLE` で実行されます。`sql/00_setup.sql` がこのロールに付けるのは次だけです。`01`〜`06` をこのロールで流し、手元の Live 版もこのロールで接続して、足りない権限がないことを確かめました。

- `INVOICE_CHECK_WH` の USAGE、`INVOICE_CHECK_DB` の USAGE
- `DOCS`・`AP` スキーマの USAGE と CREATE TABLE・VIEW・STAGE・FILE FORMAT・FUNCTION・PROCEDURE（セットアップのオブジェクトを作るため）
- `APP` スキーマの USAGE と CREATE APPLICATION SERVICE・CREATE ARTIFACT REPOSITORY・CREATE STAGE（`snow app deploy` がアプリ・成果物のリポジトリ・コードのステージを作るため）
- AI 関数の権限 `USE AI FUNCTION AI_EXTRACT`・`AI_CLASSIFY`・`AI_COMPLETE`（関数ごと）、データベースロール `SNOWFLAKE.AI_FUNCTIONS_USER`、モデルのアプリケーションロール `SNOWFLAKE."CORTEX-MODEL-ROLE-CLAUDE-SONNET-4-5"`（下書きのモデル。`APP_AI_MODEL` で変えられます）

`INVOICE_CHECK_VIEWER` には DB と `APP` スキーマの USAGE だけを付け、手順 9 でアプリの USAGE を付けます。画面からの書き込みは `AP.DECISIONS`（MERGE）と `AP.CORRECTIONS`（INSERT）だけで、値はすべてバインド変数で渡します。アプリが DDL を流すことはありません。

### 費用と所要時間の目安

- 所要時間: セットアップ（`00`〜`06`）で 10〜15 分、デプロイで 5〜15 分
- 課金されるもの: `AI_CLASSIFY`（39 通）・`AI_EXTRACT`（請求書 37 枚・契約書 10 件）のトークン（セットアップのとき 1 回）、画面から下書きを作るたびの `AI_COMPLETE` のトークン（照合の結果を入れた短いプロンプトと、300 字ほどの下書き）、`INVOICE_CHECK_WH` のクエリ（XSMALL、60 秒で停止）、App Runtime のアプリが動いているあいだのコンピュート（Serverless はリクエストで起動し、1 時間以上使われないと停止します）、ステージのストレージ（PDF 約 7 MB）
- 料金は [Snowflake のサービス利用表](https://www.snowflake.com/legal-files/CreditConsumptionTable.pdf)で確かめてください
- **アプリは撤去するまで課金が続きます。** 使い終わったら次の「撤去」を実行してください

### 撤去

```bash
snow sql -c <接続名> -f sql/cleanup.sql
```

アプリ・`INVOICE_CHECK_DB`（ステージ・テーブル・アプリのコードを含む）・ウェアハウス・2 つのロールを消し、最後に `SHOW DATABASES / WAREHOUSES / ROLES LIKE 'INVOICE_CHECK%'` が空であることを表示します。

## 既知の制限

- 登録番号は形式（T と 13 桁）と取引先マスタとの一致だけを確かめます。国税庁の公表サイトとの照合や、チェックディジットの検証はしません
- 読み取りの精度は、合成した 37 枚（6 種類のレイアウト、2 ページの請求書、FAX を模した画像だけの PDF、スキャンの再送を含む）で、印字した値 481 個がすべて一致したという結果です。実際の請求書（手書き・汚れ・複雑な表）では、読み取りを人が確かめる手順が要ります
- `AI_EXTRACT` の表の citation は、表全体に 1 つの枠です（行ごとの枠はありません）。明細の行を押すと表全体が光ります
- 明細の行の修正は、Live 版の API（`/api/corrections` に `lineNo`）だけが受け付け、画面では見出しの項目だけを直せます。サンプル版では、修正しても照合をやり直しません
- 品目・契約の料金表との突き合わせは、名前の近さ（`JAROWINKLER_SIMILARITY`）で行います。品目コードを印字する取引先なら、コードで突き合わせる方が確かです
- 照合はセットアップの時点と、画面で修正したときに流れます。新しい書類が届くたびに自動で流す仕組み（ストリームとタスク）は入れていません
- 下書きの文面は AI が作るので、毎回少しずつ変わります。送信はしません。内容は人が確かめてから使ってください
- App Runtime へのデプロイは、一度目が CLI の事前チェックで「`compute_resource SERVERLESS is not enabled for this account.`」と止まり、`snow app setup --capabilities --format json` が `serverless: true` を返すことを確かめてから同じコマンドでやり直して通りました。同じ表示が出たら、まず capabilities を確かめてください（`false` なら、そのアカウントでは Serverless が使えません）
- デプロイしたアプリは `RUNNING` になることまで確かめました。画面の操作は、同じコードを手元の `next dev`（`INVOICE_CHECK_APP_ROLE` で接続）で確かめました

## CoCo で自分のデータに合わせる

このリポジトリを CoCo で開き、たとえば次のように頼みます。手順の全体は [BUILD-GUIDE.md](BUILD-GUIDE.md) にあります。

- 「自社の取引先マスタ・発注・検収のテーブルを、`AP.VENDORS`・`AP.PO_LINES`・`AP.RECEIPTS` の形に合わせるビューを作って」
- 「自社の請求書のレイアウトに合わせて `sql/04_extract.sql` の項目と説明を直し、印字した値と突き合わせて読み取りを確かめて」
- 「支払期限と取引先マスタの支払条件の食い違いを、`AP.RUN_CHECKS` に照合として足して、例外の画面にも出して」

## ディレクトリ構成

```
sfguide-invoice-check/
├── README.md          # このファイル
├── BUILD-GUIDE.md     # しくみ・指標・自社データへの合わせ方
├── LICENSE            # Apache License 2.0
├── sql/               # Live 版のセットアップ（00〜06 を順に）と cleanup.sql
├── data/              # 合成データの生成（generate.mjs）、書類の PDF（make-docs.mjs・docs/）、CSV、README
├── docs/              # GitHub Pages（説明ページ、DESIGN.md、スクリーンショット、try/ = サンプル版、404.html）
├── tools/             # 検査・スクリーンショット・数字の確認（Playwright、facts.mjs）
└── invoice-check/     # アプリ（Next.js、Snowflake App Runtime。app.yml）
    ├── app/           #   画面と API ルート。*.sample.tsx はサンプル版の入口
    ├── components/    #   画面（*-view.tsx）、書類ビューア、印・札などの部品
    ├── lib/           #   SQL（sql.ts）と問い合わせ（ap.ts）、型、書式。lib/sample/ はサンプル版の部品
    ├── public/        #   アイコンと書類の画像（docs/*.webp）
    └── scripts/       #   build-try.mjs・write-404.mjs・record-snapshot.mjs
```

## ライセンス

[Apache License 2.0](LICENSE)。これは説明用の例で、現状のまま提供します。Snowflake の公式製品ではなく、Snowflake サポートの対象外です。

作成：Hiroki Watari（Snowflake）· 最終確認：2026年12月
