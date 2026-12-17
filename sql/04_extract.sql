-- 請求書チェック (Live): read every invoice with AI_EXTRACT (header fields + the line-item table,
-- with citations), and store the raw JSON and typed tables. Runs once in setup (a few minutes).
--   snow sql -c <connection> -f sql/04_extract.sql
-- citation => TRUE is a preview feature and needs cross-region inference. Values come back as strings;
-- the typed tables below parse them (amounts without commas or yen signs, dates as YYYY-MM-DD).
USE ROLE INVOICE_CHECK_APP_ROLE;
USE WAREHOUSE INVOICE_CHECK_WH;
USE DATABASE INVOICE_CHECK_DB;

CREATE OR REPLACE TABLE AP.INVOICE_EXTRACTS_RAW AS
SELECT
  r.DOC_ID,
  r.FILE_NAME,
  AI_EXTRACT(
    file => TO_FILE('@DOCS.INBOX', r.FILE_NAME),
    responseFormat => {
      'schema': {
        'type': 'object',
        'properties': {
          'invoice_number': {'description': '請求書番号（請求No.・No.）', 'type': 'string'},
          'invoice_date': {'description': '請求日・発行日。YYYY-MM-DD 形式（和暦は西暦に直す）', 'type': 'string'},
          'due_date': {'description': 'お支払期限。YYYY-MM-DD 形式（和暦は西暦に直す）', 'type': 'string'},
          'vendor_name': {'description': '請求書の発行者（請求元）の会社名・屋号', 'type': 'string'},
          'registration_number': {'description': '適格請求書発行事業者の登録番号（T で始まる 14 文字）。記載がなければ空', 'type': 'string'},
          'recipient': {'description': '宛先（御中の前の会社名）', 'type': 'string'},
          'po_number': {'description': 'ご注文番号・発注番号（PO- で始まる）。記載がなければ空', 'type': 'string'},
          'contract_number': {'description': '契約番号（SK- で始まる）。記載がなければ空', 'type': 'string'},
          'bank_name': {'description': 'お振込先の金融機関名（銀行・信用金庫）', 'type': 'string'},
          'bank_branch': {'description': 'お振込先の支店名', 'type': 'string'},
          'account_type': {'description': 'お振込先の預金種別（普通・当座）', 'type': 'string'},
          'account_number': {'description': 'お振込先の口座番号（数字のみ）', 'type': 'string'},
          'account_holder': {'description': 'お振込先の口座名義', 'type': 'string'},
          'subtotal': {'description': '小計（税抜）の金額。数字のみ', 'type': 'string'},
          'base_10': {'description': '10%対象の金額（税抜）。数字のみ。なければ 0', 'type': 'string'},
          'tax_10': {'description': '10%の消費税額。数字のみ。なければ 0', 'type': 'string'},
          'base_8': {'description': '8%（軽減税率）対象の金額（税抜）。数字のみ。なければ 0', 'type': 'string'},
          'tax_8': {'description': '8%の消費税額。数字のみ。なければ 0', 'type': 'string'},
          'total': {'description': 'ご請求金額（税込の合計）。数字のみ', 'type': 'string'},
          'notes': {'description': '備考・お知らせの文章（振込先の変更などの連絡）。なければ空', 'type': 'string'},
          'lines': {
            'description': '請求明細の表。品目ごとの行だけ（小計・消費税・合計の行は含めない）。複数ページにわたるときはすべての行',
            'type': 'object',
            'column_ordering': ['item', 'quantity', 'unit', 'unit_price', 'amount', 'tax_rate'],
            'properties': {
              'item': {'description': '品目・品名', 'type': 'array'},
              'quantity': {'description': '数量', 'type': 'array'},
              'unit': {'description': '単位', 'type': 'array'},
              'unit_price': {'description': '単価', 'type': 'array'},
              'amount': {'description': '金額', 'type': 'array'},
              'tax_rate': {'description': '税率', 'type': 'array'}
            }
          }
        }
      }
    },
    scores => TRUE,
    citation => TRUE
  ) AS EXTRACT_JSON,
  CURRENT_TIMESTAMP() AS EXTRACTED_AT
FROM DOCS.INBOX_REGISTER r
JOIN DOCS.DOC_TYPES t ON t.DOC_ID = r.DOC_ID
WHERE t.DOC_TYPE = '請求書';

-- AI_EXTRACT answers 'None' (a string) for a field that is not on the page.
CREATE OR REPLACE FUNCTION AP.CLEAN(S VARCHAR) RETURNS VARCHAR AS
$$ NULLIF(NULLIF(TRIM(S), 'None'), '') $$;
-- '¥1,234-' / '1,234円' -> 1234
CREATE OR REPLACE FUNCTION AP.TO_AMOUNT(S VARCHAR) RETURNS NUMBER(14,0) AS
$$ TRY_TO_NUMBER(REGEXP_REPLACE(AP.CLEAN(S), '[^0-9.\\-]', '')) $$;
-- '8%※' -> 8
CREATE OR REPLACE FUNCTION AP.TO_RATE(S VARCHAR) RETURNS NUMBER(3,0) AS
$$ TRY_TO_NUMBER(REGEXP_SUBSTR(AP.CLEAN(S), '[0-9]+')) $$;

-- Typed header fields (one row per invoice)
CREATE OR REPLACE TABLE AP.INVOICE_EXTRACTS AS
SELECT
  DOC_ID, FILE_NAME,
  AP.CLEAN(EXTRACT_JSON:response:invoice_number::STRING) AS INVOICE_NUMBER,
  TRY_TO_DATE(AP.CLEAN(EXTRACT_JSON:response:invoice_date::STRING)) AS INVOICE_DATE,
  TRY_TO_DATE(AP.CLEAN(EXTRACT_JSON:response:due_date::STRING)) AS DUE_DATE,
  AP.CLEAN(EXTRACT_JSON:response:vendor_name::STRING) AS VENDOR_NAME,
  REPLACE(AP.CLEAN(EXTRACT_JSON:response:registration_number::STRING), ' ', '') AS REGISTRATION_NO,
  AP.CLEAN(EXTRACT_JSON:response:recipient::STRING) AS RECIPIENT,
  AP.CLEAN(EXTRACT_JSON:response:po_number::STRING) AS PO_NO,
  AP.CLEAN(EXTRACT_JSON:response:contract_number::STRING) AS CONTRACT_NO,
  AP.CLEAN(EXTRACT_JSON:response:bank_name::STRING) AS BANK_NAME,
  AP.CLEAN(EXTRACT_JSON:response:bank_branch::STRING) AS BANK_BRANCH,
  AP.CLEAN(EXTRACT_JSON:response:account_type::STRING) AS ACCOUNT_TYPE,
  REGEXP_REPLACE(AP.CLEAN(EXTRACT_JSON:response:account_number::STRING), '[^0-9]', '') AS ACCOUNT_NO,
  AP.CLEAN(EXTRACT_JSON:response:account_holder::STRING) AS ACCOUNT_HOLDER,
  AP.TO_AMOUNT(EXTRACT_JSON:response:subtotal::STRING) AS SUBTOTAL,
  COALESCE(AP.TO_AMOUNT(EXTRACT_JSON:response:base_10::STRING), 0) AS BASE_10,
  COALESCE(AP.TO_AMOUNT(EXTRACT_JSON:response:tax_10::STRING), 0) AS TAX_10,
  COALESCE(AP.TO_AMOUNT(EXTRACT_JSON:response:base_8::STRING), 0) AS BASE_8,
  COALESCE(AP.TO_AMOUNT(EXTRACT_JSON:response:tax_8::STRING), 0) AS TAX_8,
  AP.TO_AMOUNT(EXTRACT_JSON:response:total::STRING) AS TOTAL,
  AP.CLEAN(EXTRACT_JSON:response:notes::STRING) AS NOTES,
  ARRAY_SIZE(EXTRACT_JSON:response:lines:item) AS LINE_COUNT,
  EXTRACT_JSON:error::STRING AS EXTRACT_ERROR
FROM AP.INVOICE_EXTRACTS_RAW;

-- Typed line items (one row per table row; the arrays are columns of the same length)
CREATE OR REPLACE TABLE AP.INVOICE_LINES AS
SELECT
  r.DOC_ID,
  f.INDEX + 1 AS LINE_NO,
  AP.CLEAN(f.VALUE::STRING) AS ITEM,
  AP.TO_AMOUNT(r.EXTRACT_JSON:response:lines:quantity[f.INDEX]::STRING) AS QTY,
  AP.CLEAN(r.EXTRACT_JSON:response:lines:unit[f.INDEX]::STRING) AS UNIT,
  AP.TO_AMOUNT(r.EXTRACT_JSON:response:lines:unit_price[f.INDEX]::STRING) AS UNIT_PRICE,
  AP.TO_AMOUNT(r.EXTRACT_JSON:response:lines:amount[f.INDEX]::STRING) AS AMOUNT,
  AP.TO_RATE(r.EXTRACT_JSON:response:lines:tax_rate[f.INDEX]::STRING) AS TAX_RATE
FROM AP.INVOICE_EXTRACTS_RAW r,
  LATERAL FLATTEN(INPUT => r.EXTRACT_JSON:response:lines:item) f;

-- Citations (preview): page and box per field, in percent of the page. Tables get one box per page.
CREATE OR REPLACE TABLE AP.INVOICE_CITATIONS AS
SELECT
  r.DOC_ID,
  k.KEY AS FIELD,
  b.INDEX AS BOX_NO,
  b.VALUE:page::NUMBER AS PAGE,
  b.VALUE:upper_left[0]::FLOAT AS X1, b.VALUE:upper_left[1]::FLOAT AS Y1,
  b.VALUE:lower_right[0]::FLOAT AS X2, b.VALUE:lower_right[1]::FLOAT AS Y2
FROM AP.INVOICE_EXTRACTS_RAW r,
  LATERAL FLATTEN(INPUT => r.EXTRACT_JSON:citations:bounding_boxes) k,
  LATERAL FLATTEN(INPUT => k.VALUE) b;

-- How well did AI_EXTRACT read the printed values? (expected values come from data/generate.mjs)
SELECT x.FIELD,
  COUNT(*) AS INVOICES,
  COUNT_IF(COALESCE(x.EXPECTED, '') = COALESCE(CASE x.FIELD
    WHEN 'invoice_number' THEN e.INVOICE_NUMBER WHEN 'invoice_date' THEN TO_VARCHAR(e.INVOICE_DATE)
    WHEN 'due_date' THEN TO_VARCHAR(e.DUE_DATE) WHEN 'registration_number' THEN e.REGISTRATION_NO
    WHEN 'po_number' THEN e.PO_NO WHEN 'bank_account_number' THEN e.ACCOUNT_NO
    WHEN 'subtotal' THEN TO_VARCHAR(e.SUBTOTAL) WHEN 'base_10' THEN TO_VARCHAR(e.BASE_10) WHEN 'tax_10' THEN TO_VARCHAR(e.TAX_10)
    WHEN 'base_8' THEN TO_VARCHAR(e.BASE_8) WHEN 'tax_8' THEN TO_VARCHAR(e.TAX_8) WHEN 'total' THEN TO_VARCHAR(e.TOTAL)
    WHEN 'line_count' THEN TO_VARCHAR(e.LINE_COUNT) END, '')) AS CORRECT
FROM AP.EXPECTED_FIELDS x JOIN AP.INVOICE_EXTRACTS e ON e.FILE_NAME = x.FILE_NAME
GROUP BY x.FIELD ORDER BY x.FIELD;
