# BUILD-GUIDE：請求書チェックのしくみと、自社に合わせる手順

このパックを理解して、自社のデータに合わせて作り直す人のための文書です。動かす手順は [README](README.md)、
合成データの筋書きは [data/README.md](data/README.md) にあります。

## 1. 成果と使う人

請求書が届いてから支払うまでの「読む・突き合わせる・止める」を Snowflake に任せ、人は根拠のついた例外だけを判断します。

| 使う人 | 毎日の画面 | 下す判断 |
| --- | --- | --- |
| 買掛金の担当 | 受領一覧・請求書・例外 | 読み取りの誤りを直す。照合OK を承認する。指摘を取引先に確かめる |
| 経理課長 | 例外・支払予定 | 支払保留・差し戻しを決める。支払日ごとの支払額を確かめる |
| 購買・法務 | 契約書・契約の詳細 | 自動更新の前に解約を申し入れるか。価格改定が条項どおりか |

## 2. アーキテクチャ

```mermaid
flowchart LR
  subgraph files[書類]
    pdf[請求書・見積書・納品書の PDF]
    cpdf[契約書の PDF]
  end
  subgraph sf[Snowflake（INVOICE_CHECK_DB）]
    st[内部ステージ DOCS.INBOX / DOCS.CONTRACTS<br>SNOWFLAKE_SSE・ディレクトリテーブル]
    cls[AI_CLASSIFY<br>DOCS.DOC_TYPES]
    ext[AI_EXTRACT（scores・citation）<br>AP.INVOICE_EXTRACTS / INVOICE_LINES / INVOICE_CITATIONS]
    cex[AI_EXTRACT<br>AP.CONTRACT_TERMS / CONTRACT_PRICES]
    mst[マスタ<br>VENDORS・ITEMS・PO_LINES・RECEIPTS・CONTRACTS]
    chk[AP.RUN_CHECKS()<br>Snowflake Scripting → AP.CHECK_RESULTS]
    vw[ビュー<br>V_DOC_STATUS・V_LINE_MATCH・V_JOURNAL・V_CONTRACTS]
    dec[AP.DECISIONS / AP.CORRECTIONS]
    llm[AI_COMPLETE<br>claude-sonnet-4-5]
  end
  app[請求書チェック<br>Next.js on App Runtime]
  pdf --> st
  cpdf --> st
  st --> cls --> ext
  st --> cex
  ext --> chk
  cex --> chk
  mst --> chk
  chk --> vw
  dec --> vw
  vw --> app
  app -- 判断・修正（バインド変数） --> dec
  dec -- 修正のあと --> chk
  app -- 確認の下書き --> llm
```

| Snowflake の機能 | 使っている場所 | いつ動くか |
| --- | --- | --- |
| 内部ステージ（`SNOWFLAKE_SSE`）・ディレクトリテーブル | `sql/01_schema.sql`、`sql/02_load.sql` | セットアップ |
| `AI_CLASSIFY`（ファイル入力。プレビュー） | `sql/03_classify.sql` → `DOCS.DOC_TYPES` | セットアップ（書類が届いたとき） |
| `AI_EXTRACT`（JSON スキーマ・`column_ordering` の表・`scores`・`citation`（プレビュー）） | `sql/04_extract.sql`（請求書）、`sql/05_contracts.sql`（契約書） | セットアップ |
| Snowflake Scripting | `AP.RUN_CHECKS()`（`sql/06_checks.sql`） | セットアップと、画面で読み取り値を直したとき |
| ビュー | `AP.V_DOC_STATUS`・`V_INVOICES`・`V_LINES`・`V_LINE_MATCH`・`V_JOURNAL`・`V_CONTRACTS` | 画面を開くたび |
| `AI_COMPLETE` | `invoice-check/lib/ap.ts` の `draft()`（プロンプトはバインド変数） | 画面で下書きのボタンを押したとき |
| Snowflake App Runtime | `invoice-check/app.yml`（Serverless・Node） | 常時（使われないと停止） |

**ガバナンス**

- アプリは所有者の権限で動き、すべての問い合わせが `INVOICE_CHECK_APP_ROLE` で実行されます。開く人には `INVOICE_CHECK_VIEWER` を付け、アプリの USAGE だけを渡します
- 画面からの書き込みは `AP.DECISIONS`（MERGE）と `AP.CORRECTIONS`（INSERT）だけです。値はバインド変数、項目名は許可した一覧（`EDITABLE_FIELDS`）だけを受け付けます。誰がいつ直したかが残り、読み取り値そのものは書き換えません（`V_CORRECTIONS_LATEST` で上書きして見せる）
- 下書きの AI に渡すのは、照合の結果と請求書の見出しの値だけです。口座番号は画面では下 4 桁だけを表示します。本番では、口座番号の列にマスキングポリシーを付け、経理のロールだけが全桁を見られるようにします
- AI_EXTRACT の citation は「どこから読んだか」を示すもので、値が正しいことの保証ではありません。承認の前に人が書類と見比べる手順を残します

## 3. 指標と照合

計算式は SQL（`sql/05_contracts.sql`・`sql/06_checks.sql`）のとおりに写しています。「合成データでは」の値は `node tools/facts.mjs` で確かめました。

| 指標・照合 | 定義 | 計算式 | 元 | 画面 | 合成データでは |
| --- | --- | --- | --- | --- | --- |
| 状態 | 書類ごとの、いちばん重い指摘と判断 | 請求書でなければ「対象外」、判断があれば「承認済」「保留」「差し戻し」、なければ指摘の重さ（HOLD → 支払保留、REVIEW → 要確認、WAIT → 検収待ち）、指摘なしは「照合OK」 | `AP.V_DOC_STATUS` | 受領一覧・支払予定 | 照合OK 16・承認済 14・要確認 4・支払保留 2・検収待ち 1・対象外 2 |
| 二重請求 | 同じ取引先・同じ請求書番号・同じ合計の請求書を先に受け取っている | `p.INVOICE_NUMBER = i.INVOICE_NUMBER AND p.TOTAL = i.TOTAL AND p.RECEIVED_AT < i.RECEIVED_AT`（取引先も一致） | `AP.CHECK_RESULTS`（`DUPLICATE`・HOLD） | 例外・請求書 | しおさい印刷 SS-2611-0042（12/5 の再送。¥673,200） |
| 振込先 | 請求書の振込先が取引先マスタと違う | `ACCOUNT_NO <> v.ACCOUNT_NO OR NORM(BANK_NAME) <> NORM(v.BANK_NAME) OR NORM(BANK_BRANCH) <> NORM(v.BANK_BRANCH)` | `BANK`・HOLD | 例外・請求書 | 穂波パーツ工業 HP-11-0874（¥451,550） |
| 登録番号 | 記載がない、形式が違う、マスタと違う | `REGISTRATION_NO IS NULL OR NOT REGEXP_LIKE(REGISTRATION_NO, 'T[0-9]{13}') OR REGISTRATION_NO <> v.REGISTRATION_NO`。影響額は消費税額 | `REG_NO`・REVIEW | 例外・取引先 | アトリエ・ほしくず（消費税 ¥21,000） |
| 検収 | 発注のある請求書に、検収の記録が 1 件もない | 発注の行に対応する `RECEIPTS` の件数の合計が 0 | `RECEIPT`・WAIT | 例外・請求書 | ゆうなぎ電材 YD-2611-307（税抜 ¥241,200） |
| 数量（検収） | 請求数量が検収数量を超える | `QTY > RECEIVED_QTY`。影響額 `(QTY - RECEIVED_QTY) * UNIT_PRICE` | `QTY`・REVIEW | 例外・請求書の明細 | 野分機工 NWK-26-1189（120 個に対して検収 100 個。¥62,000） |
| 単価（発注） | 請求単価が発注の単価と違う | `UNIT_PRICE <> PO_PRICE`。影響額 `(UNIT_PRICE - PO_PRICE) * QTY` | `PRICE`・REVIEW | 例外・請求書の明細 | かさね梱包資材 KS-26110097（1,200 → 1,250 円。¥10,000） |
| 単価（契約） | 請求単価が契約の料金表と違う | `UNIT_PRICE <> CONTRACT_PRICE`（料金表の品目は名前の近さ `JAROWINKLER_SIMILARITY >= 88` で対応づけ） | `CONTRACT_PRICE`・REVIEW | 例外・契約の詳細 | 同上（契約 C02 の料金表 1,200 円） |
| 税率区分 | 明細の税率が品目マスタの税率と違う | `TAX_RATE <> MASTER_RATE`。影響額 `ROUND(AMOUNT * (TAX_RATE - MASTER_RATE) / 100)` | `TAX_RATE`・REVIEW | 例外・請求書の明細 | ほしかげ食材 HKG-1121-024 の 3 品目（8% → 10%。計 ¥3,833） |
| 税率ごとの合計・計算 | 10%・8% の対象額と税額、小計・合計が明細から計算した値と合う | `SUM(AMOUNT) by TAX_RATE = BASE_10 / BASE_8`、`FLOOR(BASE_10 * 0.1) = TAX_10`、`FLOOR(BASE_8 * 0.08) = TAX_8`、`SUBTOTAL + TAX_10 + TAX_8 = TOTAL`、`QTY * UNIT_PRICE = AMOUNT` | `TAX_SUM`・`ARITH` | 請求書 | 37 枚すべて一致 |
| 仕訳案 | 借方は品目マスタの勘定科目ごとの税抜額と仮払消費税（税率ごと）、貸方は買掛金 | `SUM(AMOUNT) GROUP BY COALESCE(ACCOUNT, DEFAULT_ACCOUNT)`、`TAX_10`、`TAX_8`、`TOTAL` | `AP.V_JOURNAL` | 請求書 | 例：ほしかげ食材 HKG-1107-022 は福利厚生費 420,260・仮払消費税 2,200 と 31,860・買掛金 454,320 |
| 次の更新日・解約予告の期限 | 自動更新の契約の、今の期間の満了日の翌日と、満了日から予告の月数をさかのぼった日 | `TERM_END` = 当初の終了日を更新の月数ずつ延ばして基準日以降にした日、`NEXT_RENEWAL = TERM_END + 1 日`、`NOTICE_DEADLINE = DATEADD(month, -NOTICE_MONTHS, TERM_END)` | `AP.V_CONTRACTS` | 契約書・契約の詳細 | クラウド利用契約の予告期限 2026/12/28（あと 18 日）、警備契約は 11/30 を経過 |
| 契約の注意 | 期限が近い・過ぎた・価格改定がある | 期間満了まで 0〜60 日、予告期限まで 0〜31 日、予告期限を過ぎた、価格改定日まで 0〜180 日 | `V_CONTRACTS.FLAG` | 契約書 | 4 件（期間満了が近い・予告期限が近い・過ぎた・価格改定あり） |
| 読み取りの一致 | 請求書に印字した値と、`AI_EXTRACT` が読み取った値が同じ | `COUNT_IF(EXPECTED = 読み取り値)` を 13 項目ごとに | `sql/04_extract.sql` の最後の SELECT | —（セットアップの出力） | 481 / 481（37 枚 × 13 項目） |

## 4. CoCo で作り直す

段階ごとに、CoCo への頼み方と「できたことの確かめ方」を書きます。

1. **パックを理解する**
   - 「このリポジトリの `sql/` を順に読んで、請求書が届いてから `AP.V_DOC_STATUS` の状態になるまでの流れを図にして」
   - 確かめ方：図の各段が、この文書の 2 の表と同じになっていること
2. **そのままデプロイする**
   - 「README の手順どおりに `sql/00`〜`06` を流して、`invoice-check` を App Runtime にデプロイして。`INVOICE_CHECK_APP_ROLE` で動かして」
   - 確かめ方：`sql/04_extract.sql` の最後の出力が 13 項目すべて 37 / 37、`sql/06_checks.sql` の最後の出力で照合OK 16・承認済 14
3. **自社のデータを対応させる**
   - 「自社の取引先マスタ・発注・検収のテーブルを、`AP.VENDORS`・`AP.PO_LINES`・`AP.RECEIPTS` の形に合わせるビューを作って。列の対応は BUILD-GUIDE の 5 の表を使って」
   - 「自社の請求書を 20 枚ほどステージに置き、`sql/04_extract.sql` の項目と説明を自社の書き方に合わせて直して。経理が入力済みの値と項目ごとに突き合わせて」
   - 確かめ方：項目ごとの一致率。合わない項目は説明（`description`）を具体的にする
4. **照合と画面を合わせる**
   - 「支払期限と取引先マスタの支払条件の食い違いを、`AP.RUN_CHECKS` に照合として足して、例外の画面にも出して」
   - 「単価の差が 1% 未満なら要確認にしない、という許容の幅を足して」
   - 確かめ方：仕込んだ例外が 1 件ずつ出ること、照合OK の件数が下がりすぎないこと
5. **ガバナンスを強める**
   - 「`AP.VENDORS.ACCOUNT_NO` と請求書の口座番号にマスキングポリシーを付けて、経理のロールだけが全桁を見られるようにして」
   - 確かめ方：`INVOICE_CHECK_VIEWER` 相当のロールで、下 4 桁だけが見えること
6. **新しい書類を自動で流す**
   - 「ステージのディレクトリテーブルにストリームを作り、新しい PDF が届いたら仕分け・読み取り・照合をタスクで流して」
   - 確かめ方：PDF を 1 通足すと、数分で受領一覧に出ること

## 5. 自社データの対応表

照合と画面が使う列だけを挙げます。

| パックのテーブル・列 | 意味 | 自社の元データ（例） | 備考 |
| --- | --- | --- | --- |
| `AP.VENDORS.VENDOR_ID`・`VENDOR_NAME` | 取引先 | 取引先マスタ | 請求書との対応は登録番号が優先、なければ名前の近さ |
| `AP.VENDORS.REGISTRATION_NO` | 適格請求書発行事業者の登録番号 | 取引先マスタ（インボイス対応の項目） | 公表サイトとの照合は別に行う |
| `AP.VENDORS.BANK_NAME`・`BANK_BRANCH`・`ACCOUNT_TYPE`・`ACCOUNT_NO` | 届け出済みの振込先 | 支払先口座マスタ | 振込先の照合の基準。マスキングの対象 |
| `AP.VENDORS.PAY_RUN`・`PAYMENT_TERMS`・`DEFAULT_ACCOUNT` | 次の支払日・支払条件・既定の勘定科目 | 取引先マスタ・支払条件 | 支払予定と仕訳案に使う |
| `AP.ITEMS.ITEM_NAME`・`TAX_RATE`・`ACCOUNT` | 品目と税率区分・勘定科目 | 品目マスタ | 飲食料品は 8% |
| `AP.PO_LINES.PO_NO`・`ITEM_CODE`・`QTY`・`UNIT_PRICE` | 発注の明細 | 購買システムの発注明細 | 請求書の「ご注文番号」で対応 |
| `AP.RECEIPTS.PO_NO`・`LINE_NO`・`RECEIVED_QTY`・`RECEIVED_DATE` | 検収 | 入庫・検収の記録 | 発注の行ごとに合計する |
| `AP.CONTRACTS.CONTRACT_ID`・`VENDOR_ID`・`FILE_NAME` | 契約台帳 | 契約管理の台帳 | 条項は PDF から読む |
| `DOCS.INBOX_REGISTER.FILE_NAME`・`RECEIVED_AT`・`CHANNEL` | 受領した書類 | メールの受信・スキャンの記録 | 二重請求の「先に受け取った」の判定に使う |
| `AP.APP_CONFIG.AS_OF_DATE` | デモの「今日」 | — | 本番では `CURRENT_DATE()` に置き換える |

## 6. 検証

人が頼る前に、次を確かめます。

- **読み取り**：経理が入力済みの値（会計システムの仕訳）と、`AP.INVOICE_EXTRACTS` を項目ごとに突き合わせる。合わない項目は、citation の枠を開いて読んだ場所を確かめる
- **照合**：過去に見つかった例外（単価の違い・二重請求など）を含む月を流し、同じものが出ることを確かめる。照合OK の請求書から 10 枚ほどを人が確かめ、見逃しがないことを確かめる
- **金額**：支払予定の承認済の合計が、支払の仕組みに渡す金額と一致すること
- **ガードレール**：振込先の変更は必ず支払保留にし、メールではなく登録済みの電話番号で確かめる。AI の下書きは送信せず、人が直してから使う。承認は書類と読み取りを見比べた人が行う
