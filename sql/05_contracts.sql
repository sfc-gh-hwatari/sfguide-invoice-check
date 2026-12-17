-- 請求書チェック (Live): read the contracts with AI_EXTRACT (terms + the price list table, with
-- citations) and work out the renewal and notice dates from the demo's "today" (AP.APP_CONFIG).
--   snow sql -c <connection> -f sql/05_contracts.sql
USE ROLE INVOICE_CHECK_APP_ROLE;
USE WAREHOUSE INVOICE_CHECK_WH;
USE DATABASE INVOICE_CHECK_DB;

CREATE OR REPLACE TABLE AP.CONTRACT_EXTRACTS_RAW AS
SELECT
  c.CONTRACT_ID,
  c.FILE_NAME,
  AI_EXTRACT(
    file => TO_FILE('@DOCS.CONTRACTS', c.FILE_NAME),
    responseFormat => {
      'schema': {
        'type': 'object',
        'properties': {
          'title': {'description': '契約書の表題', 'type': 'string'},
          'counterparty': {'description': '乙（相手方）の会社名・屋号', 'type': 'string'},
          'start_date': {'description': '契約期間の開始日。YYYY-MM-DD', 'type': 'string'},
          'end_date': {'description': '契約期間の満了日（最初の期間の終わり）。YYYY-MM-DD', 'type': 'string'},
          'auto_renewal': {'description': '期間満了時に自動更新されるか。「あり」か「なし」', 'type': 'string'},
          'renewal_months': {'description': '自動更新されるときの更新期間の月数（1年なら 12）。数字のみ。なければ空', 'type': 'string'},
          'notice_months': {'description': '更新しない・解約するときに、期間満了の何か月前までに申し出が必要か。数字のみ。なければ空', 'type': 'string'},
          'renewal_clause': {'description': '契約期間と更新についての条文の文章', 'type': 'string'},
          'termination_clause': {'description': '解約についての条文の文章', 'type': 'string'},
          'payment_terms': {'description': '支払条件（締め日と支払日）の文章', 'type': 'string'},
          'price_revision': {'description': '価格改定についての条文の文章。なければ空', 'type': 'string'},
          'price_revision_date': {'description': '価格改定が始まる日。YYYY-MM-DD。記載がなければ空', 'type': 'string'},
          'cap': {'description': '上限（金額・数量・時間）についての条文の文章。なければ空', 'type': 'string'},
          'bank_change': {'description': '振込先口座の変更の手続きについての条文の文章。なければ空', 'type': 'string'},
          'prices': {
            'description': '別紙「料金表」の表。なければ空',
            'type': 'object',
            'column_ordering': ['item', 'unit', 'unit_price'],
            'properties': {
              'item': {'description': '品目', 'type': 'array'},
              'unit': {'description': '単位', 'type': 'array'},
              'unit_price': {'description': '単価（税抜・円）', 'type': 'array'}
            }
          }
        }
      }
    },
    citation => TRUE
  ) AS EXTRACT_JSON,
  CURRENT_TIMESTAMP() AS EXTRACTED_AT
FROM AP.CONTRACTS c;

CREATE OR REPLACE TABLE AP.CONTRACT_TERMS AS
SELECT
  x.CONTRACT_ID, c.VENDOR_ID, x.FILE_NAME, c.OWNER_DEPT,
  AP.CLEAN(EXTRACT_JSON:response:title::STRING) AS TITLE,
  AP.CLEAN(EXTRACT_JSON:response:counterparty::STRING) AS COUNTERPARTY,
  TRY_TO_DATE(AP.CLEAN(EXTRACT_JSON:response:start_date::STRING)) AS START_DATE,
  TRY_TO_DATE(AP.CLEAN(EXTRACT_JSON:response:end_date::STRING)) AS END_DATE,
  AP.CLEAN(EXTRACT_JSON:response:auto_renewal::STRING) = 'あり' AS AUTO_RENEWAL,
  TRY_TO_NUMBER(AP.CLEAN(EXTRACT_JSON:response:renewal_months::STRING)) AS RENEWAL_MONTHS,
  TRY_TO_NUMBER(AP.CLEAN(EXTRACT_JSON:response:notice_months::STRING)) AS NOTICE_MONTHS,
  AP.CLEAN(EXTRACT_JSON:response:renewal_clause::STRING) AS RENEWAL_CLAUSE,
  AP.CLEAN(EXTRACT_JSON:response:termination_clause::STRING) AS TERMINATION_CLAUSE,
  AP.CLEAN(EXTRACT_JSON:response:payment_terms::STRING) AS PAYMENT_TERMS,
  AP.CLEAN(EXTRACT_JSON:response:price_revision::STRING) AS PRICE_REVISION,
  TRY_TO_DATE(AP.CLEAN(EXTRACT_JSON:response:price_revision_date::STRING)) AS PRICE_REVISION_DATE,
  AP.CLEAN(EXTRACT_JSON:response:cap::STRING) AS CAP,
  AP.CLEAN(EXTRACT_JSON:response:bank_change::STRING) AS BANK_CHANGE,
  EXTRACT_JSON:error::STRING AS EXTRACT_ERROR
FROM AP.CONTRACT_EXTRACTS_RAW x JOIN AP.CONTRACTS c ON c.CONTRACT_ID = x.CONTRACT_ID;

CREATE OR REPLACE TABLE AP.CONTRACT_PRICES AS
SELECT
  x.CONTRACT_ID,
  f.INDEX + 1 AS ROW_NO,
  AP.CLEAN(f.VALUE::STRING) AS ITEM,
  AP.CLEAN(x.EXTRACT_JSON:response:prices:unit[f.INDEX]::STRING) AS UNIT,
  AP.TO_AMOUNT(x.EXTRACT_JSON:response:prices:unit_price[f.INDEX]::STRING) AS UNIT_PRICE
FROM AP.CONTRACT_EXTRACTS_RAW x,
  LATERAL FLATTEN(INPUT => x.EXTRACT_JSON:response:prices:item) f
WHERE AP.CLEAN(f.VALUE::STRING) IS NOT NULL;

CREATE OR REPLACE TABLE AP.CONTRACT_CITATIONS AS
SELECT x.CONTRACT_ID, k.KEY AS FIELD, b.INDEX AS BOX_NO, b.VALUE:page::NUMBER AS PAGE,
  b.VALUE:upper_left[0]::FLOAT AS X1, b.VALUE:upper_left[1]::FLOAT AS Y1,
  b.VALUE:lower_right[0]::FLOAT AS X2, b.VALUE:lower_right[1]::FLOAT AS Y2
FROM AP.CONTRACT_EXTRACTS_RAW x,
  LATERAL FLATTEN(INPUT => x.EXTRACT_JSON:citations:bounding_boxes) k,
  LATERAL FLATTEN(INPUT => k.VALUE) b;

-- Current term, next renewal and the notice deadline, counted from the demo's "today".
--   A term that has already ended rolls forward by the renewal period (auto renewal only).
--   Notice deadline = end of the current term minus the notice period (e.g. 2027-02-28 - 2 months).
CREATE OR REPLACE VIEW AP.V_CONTRACTS AS
WITH base AS (
  SELECT t.*, cfg.AS_OF_DATE,
    CASE WHEN t.AUTO_RENEWAL AND t.END_DATE < cfg.AS_OF_DATE
      THEN DATEADD(month, COALESCE(t.RENEWAL_MONTHS, 12) * CEIL(MONTHS_BETWEEN(cfg.AS_OF_DATE, t.END_DATE) / COALESCE(t.RENEWAL_MONTHS, 12)), t.END_DATE)
      ELSE t.END_DATE END AS TERM_END
  FROM AP.CONTRACT_TERMS t CROSS JOIN AP.APP_CONFIG cfg
)
SELECT b.*,
  IFF(b.AUTO_RENEWAL, DATEADD(day, 1, b.TERM_END), NULL) AS NEXT_RENEWAL,
  IFF(b.NOTICE_MONTHS IS NOT NULL, DATEADD(month, -b.NOTICE_MONTHS, b.TERM_END), NULL) AS NOTICE_DEADLINE,
  DATEDIFF(day, b.AS_OF_DATE, IFF(b.NOTICE_MONTHS IS NOT NULL, DATEADD(month, -b.NOTICE_MONTHS, b.TERM_END), NULL)) AS NOTICE_DAYS_LEFT,
  DATEDIFF(day, b.AS_OF_DATE, b.TERM_END) AS TERM_DAYS_LEFT,
  CASE
    WHEN NOT b.AUTO_RENEWAL AND DATEDIFF(day, b.AS_OF_DATE, b.TERM_END) BETWEEN 0 AND 60 THEN '期間満了が近い'
    WHEN b.AUTO_RENEWAL AND b.NOTICE_MONTHS IS NOT NULL AND DATEDIFF(day, b.AS_OF_DATE, DATEADD(month, -b.NOTICE_MONTHS, b.TERM_END)) BETWEEN 0 AND 31 THEN '解約予告の期限が近い'
    WHEN b.AUTO_RENEWAL AND b.NOTICE_MONTHS IS NOT NULL AND DATEDIFF(day, b.AS_OF_DATE, DATEADD(month, -b.NOTICE_MONTHS, b.TERM_END)) < 0 THEN '予告期限を過ぎた（自動更新）'
    WHEN b.PRICE_REVISION_DATE IS NOT NULL AND DATEDIFF(day, b.AS_OF_DATE, b.PRICE_REVISION_DATE) BETWEEN 0 AND 180 THEN '価格改定あり'
    ELSE NULL END AS FLAG
FROM base b;

SELECT CONTRACT_ID, TITLE, START_DATE, END_DATE, AUTO_RENEWAL, NOTICE_MONTHS, TERM_END, NOTICE_DEADLINE, NOTICE_DAYS_LEFT, FLAG
FROM AP.V_CONTRACTS ORDER BY CONTRACT_ID;
