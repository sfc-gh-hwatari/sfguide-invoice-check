-- 請求書チェック (Live): views over the extracted invoices, the checks procedure AP.RUN_CHECKS()
-- (Snowflake Scripting), and the views the app reads. Run after 04 and 05:
--   snow sql -c <connection> -f sql/06_checks.sql
USE ROLE INVOICE_CHECK_APP_ROLE;
USE WAREHOUSE INVOICE_CHECK_WH;
USE DATABASE INVOICE_CHECK_DB;

CREATE OR REPLACE FUNCTION AP.NORM(S VARCHAR) RETURNS VARCHAR AS
$$ REGEXP_REPLACE(COALESCE(S, ''), '[\\s　]', '') $$;

-- ---------------------------------------------------------------------------
-- Extracted values with the person's corrections applied (latest correction per field)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE VIEW AP.V_CORRECTIONS_LATEST AS
SELECT * FROM AP.CORRECTIONS
QUALIFY ROW_NUMBER() OVER (PARTITION BY DOC_ID, FIELD, COALESCE(LINE_NO, 0) ORDER BY CORRECTED_AT DESC) = 1;

CREATE OR REPLACE VIEW AP.V_INVOICES AS
WITH c AS (
  SELECT DOC_ID,
    MAX(IFF(FIELD = 'invoice_number', VALUE, NULL)) AS INVOICE_NUMBER,
    MAX(IFF(FIELD = 'invoice_date', VALUE, NULL)) AS INVOICE_DATE,
    MAX(IFF(FIELD = 'due_date', VALUE, NULL)) AS DUE_DATE,
    MAX(IFF(FIELD = 'registration_number', VALUE, NULL)) AS REGISTRATION_NO,
    MAX(IFF(FIELD = 'po_number', VALUE, NULL)) AS PO_NO,
    MAX(IFF(FIELD = 'bank_name', VALUE, NULL)) AS BANK_NAME,
    MAX(IFF(FIELD = 'bank_branch', VALUE, NULL)) AS BANK_BRANCH,
    MAX(IFF(FIELD = 'account_number', VALUE, NULL)) AS ACCOUNT_NO,
    MAX(IFF(FIELD = 'subtotal', VALUE, NULL)) AS SUBTOTAL,
    MAX(IFF(FIELD = 'base_10', VALUE, NULL)) AS BASE_10,
    MAX(IFF(FIELD = 'tax_10', VALUE, NULL)) AS TAX_10,
    MAX(IFF(FIELD = 'base_8', VALUE, NULL)) AS BASE_8,
    MAX(IFF(FIELD = 'tax_8', VALUE, NULL)) AS TAX_8,
    MAX(IFF(FIELD = 'total', VALUE, NULL)) AS TOTAL
  FROM AP.V_CORRECTIONS_LATEST WHERE LINE_NO IS NULL GROUP BY DOC_ID
)
SELECT
  e.DOC_ID, e.FILE_NAME, r.RECEIVED_AT, r.CHANNEL,
  COALESCE(c.INVOICE_NUMBER, e.INVOICE_NUMBER) AS INVOICE_NUMBER,
  COALESCE(TRY_TO_DATE(c.INVOICE_DATE), e.INVOICE_DATE) AS INVOICE_DATE,
  COALESCE(TRY_TO_DATE(c.DUE_DATE), e.DUE_DATE) AS DUE_DATE,
  e.VENDOR_NAME,
  COALESCE(c.REGISTRATION_NO, e.REGISTRATION_NO) AS REGISTRATION_NO,
  COALESCE(c.PO_NO, e.PO_NO) AS PO_NO,
  e.CONTRACT_NO,
  COALESCE(c.BANK_NAME, e.BANK_NAME) AS BANK_NAME,
  COALESCE(c.BANK_BRANCH, e.BANK_BRANCH) AS BANK_BRANCH,
  e.ACCOUNT_TYPE,
  COALESCE(c.ACCOUNT_NO, e.ACCOUNT_NO) AS ACCOUNT_NO,
  e.ACCOUNT_HOLDER,
  COALESCE(TRY_TO_NUMBER(c.SUBTOTAL), e.SUBTOTAL) AS SUBTOTAL,
  COALESCE(TRY_TO_NUMBER(c.BASE_10), e.BASE_10) AS BASE_10,
  COALESCE(TRY_TO_NUMBER(c.TAX_10), e.TAX_10) AS TAX_10,
  COALESCE(TRY_TO_NUMBER(c.BASE_8), e.BASE_8) AS BASE_8,
  COALESCE(TRY_TO_NUMBER(c.TAX_8), e.TAX_8) AS TAX_8,
  COALESCE(TRY_TO_NUMBER(c.TOTAL), e.TOTAL) AS TOTAL,
  e.NOTES, e.LINE_COUNT
FROM AP.INVOICE_EXTRACTS e
JOIN DOCS.INBOX_REGISTER r ON r.DOC_ID = e.DOC_ID
LEFT JOIN c ON c.DOC_ID = e.DOC_ID;

CREATE OR REPLACE VIEW AP.V_LINES AS
WITH c AS (
  SELECT DOC_ID, LINE_NO,
    MAX(IFF(FIELD = 'quantity', VALUE, NULL)) AS QTY,
    MAX(IFF(FIELD = 'unit_price', VALUE, NULL)) AS UNIT_PRICE,
    MAX(IFF(FIELD = 'amount', VALUE, NULL)) AS AMOUNT,
    MAX(IFF(FIELD = 'tax_rate', VALUE, NULL)) AS TAX_RATE
  FROM AP.V_CORRECTIONS_LATEST WHERE LINE_NO IS NOT NULL GROUP BY DOC_ID, LINE_NO
)
SELECT l.DOC_ID, l.LINE_NO, l.ITEM, l.UNIT,
  COALESCE(TRY_TO_NUMBER(c.QTY), l.QTY) AS QTY,
  COALESCE(TRY_TO_NUMBER(c.UNIT_PRICE), l.UNIT_PRICE) AS UNIT_PRICE,
  COALESCE(TRY_TO_NUMBER(c.AMOUNT), l.AMOUNT) AS AMOUNT,
  COALESCE(TRY_TO_NUMBER(c.TAX_RATE), l.TAX_RATE) AS TAX_RATE
FROM AP.INVOICE_LINES l LEFT JOIN c ON c.DOC_ID = l.DOC_ID AND c.LINE_NO = l.LINE_NO;

-- Which vendor sent it: the registration number first, otherwise the closest name
CREATE OR REPLACE VIEW AP.V_INVOICE_VENDOR AS
SELECT i.DOC_ID, v.VENDOR_ID,
  IFF(v.REGISTRATION_NO IS NOT NULL AND v.REGISTRATION_NO = i.REGISTRATION_NO, '登録番号', '名称') AS MATCHED_BY
FROM AP.V_INVOICES i
JOIN AP.VENDORS v
  ON v.REGISTRATION_NO = i.REGISTRATION_NO OR JAROWINKLER_SIMILARITY(AP.NORM(v.VENDOR_NAME), AP.NORM(i.VENDOR_NAME)) >= 92
QUALIFY ROW_NUMBER() OVER (PARTITION BY i.DOC_ID ORDER BY IFF(v.REGISTRATION_NO = i.REGISTRATION_NO, 0, 1), JAROWINKLER_SIMILARITY(AP.NORM(v.VENDOR_NAME), AP.NORM(i.VENDOR_NAME)) DESC) = 1;

-- Each invoice line matched to the vendor's item master (closest name), the PO line, receipts and contract price
CREATE OR REPLACE VIEW AP.V_LINE_MATCH AS
WITH li AS (
  SELECT l.*, iv.VENDOR_ID, it.ITEM_CODE, it.ITEM_NAME AS MASTER_NAME, it.TAX_RATE AS MASTER_RATE, it.ACCOUNT
  FROM AP.V_LINES l
  JOIN AP.V_INVOICE_VENDOR iv ON iv.DOC_ID = l.DOC_ID
  LEFT JOIN AP.ITEMS it ON it.VENDOR_ID = iv.VENDOR_ID AND JAROWINKLER_SIMILARITY(AP.NORM(it.ITEM_NAME), AP.NORM(l.ITEM)) >= 85
  QUALIFY ROW_NUMBER() OVER (PARTITION BY l.DOC_ID, l.LINE_NO ORDER BY JAROWINKLER_SIMILARITY(AP.NORM(it.ITEM_NAME), AP.NORM(l.ITEM)) DESC NULLS LAST) = 1
), rc AS (
  SELECT PO_NO, LINE_NO, SUM(RECEIVED_QTY)::NUMBER(12,0) AS RECEIVED_QTY, MAX(RECEIVED_DATE) AS RECEIVED_DATE, COUNT(*) AS RECEIPTS
  FROM AP.RECEIPTS GROUP BY PO_NO, LINE_NO
), cp AS (
  SELECT k.VENDOR_ID, p.* FROM AP.CONTRACT_PRICES p JOIN AP.CONTRACTS k ON k.CONTRACT_ID = p.CONTRACT_ID
)
SELECT li.*, i.PO_NO, pl.LINE_NO AS PO_LINE_NO, pl.QTY::NUMBER(12,0) AS PO_QTY, pl.UNIT_PRICE AS PO_PRICE,
  rc.RECEIVED_QTY, rc.RECEIVED_DATE, COALESCE(rc.RECEIPTS, 0) AS RECEIPTS,
  cp.CONTRACT_ID, cp.ITEM AS CONTRACT_ITEM, cp.UNIT_PRICE AS CONTRACT_PRICE
FROM li
JOIN AP.V_INVOICES i ON i.DOC_ID = li.DOC_ID
LEFT JOIN AP.PO_LINES pl ON pl.PO_NO = i.PO_NO AND pl.ITEM_CODE = li.ITEM_CODE
LEFT JOIN rc ON rc.PO_NO = pl.PO_NO AND rc.LINE_NO = pl.LINE_NO
LEFT JOIN cp ON cp.VENDOR_ID = li.VENDOR_ID AND JAROWINKLER_SIMILARITY(AP.NORM(cp.ITEM), AP.NORM(li.ITEM)) >= 88
QUALIFY ROW_NUMBER() OVER (PARTITION BY li.DOC_ID, li.LINE_NO ORDER BY JAROWINKLER_SIMILARITY(AP.NORM(cp.ITEM), AP.NORM(li.ITEM)) DESC NULLS LAST) = 1;

-- ---------------------------------------------------------------------------
-- Checks
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS AP.CHECK_RESULTS (
  DOC_ID VARCHAR, CHECK_CODE VARCHAR, CHECK_NAME VARCHAR, SEVERITY VARCHAR, LINE_NO NUMBER, FIELD VARCHAR,
  EXPECTED VARCHAR, ACTUAL VARCHAR, AMOUNT_IMPACT NUMBER(14,0), EVIDENCE VARCHAR, NEXT_ACTION VARCHAR, CHECKED_AT TIMESTAMP_NTZ);

CREATE OR REPLACE PROCEDURE AP.RUN_CHECKS()
RETURNS VARCHAR
LANGUAGE SQL
EXECUTE AS OWNER
AS
$$
DECLARE
  issues NUMBER;
BEGIN
  DELETE FROM AP.CHECK_RESULTS;

  -- Severity: HOLD (支払保留) > REVIEW (要確認) > WAIT (検収待ち) > OK
  INSERT INTO AP.CHECK_RESULTS (DOC_ID, CHECK_CODE, CHECK_NAME, SEVERITY, LINE_NO, FIELD, EXPECTED, ACTUAL, AMOUNT_IMPACT, EVIDENCE, NEXT_ACTION)
  -- 取引先: not in the vendor master
  SELECT i.DOC_ID, 'VENDOR', '取引先', 'HOLD', NULL, 'vendor_name', NULL, i.VENDOR_NAME, i.TOTAL,
    '請求元が取引先マスタに見つかりません。', '取引先の登録（審査）が済むまで支払わない。'
  FROM AP.V_INVOICES i LEFT JOIN AP.V_INVOICE_VENDOR iv ON iv.DOC_ID = i.DOC_ID WHERE iv.VENDOR_ID IS NULL
  UNION ALL
  -- 二重請求: the same vendor, invoice number and total received before
  SELECT i.DOC_ID, 'DUPLICATE', '二重請求', 'HOLD', NULL, 'invoice_number',
    p.DOC_ID || '（' || TO_CHAR(p.RECEIVED_AT, 'MM/DD') || ' 受領）', i.INVOICE_NUMBER, i.TOTAL,
    '同じ請求書番号・同じ金額（' || TO_CHAR(i.TOTAL, '999,999,999') || ' 円）の請求書を ' || TO_CHAR(p.RECEIVED_AT, 'MM/DD') || ' に ' || p.CHANNEL || 'で受領済みです（' || p.DOC_ID || '）。',
    '2 通目は支払わずに保留する。取引先に再送の理由を確認し、1 通目だけを支払う。'
  FROM AP.V_INVOICES i
  JOIN AP.V_INVOICE_VENDOR iv ON iv.DOC_ID = i.DOC_ID
  JOIN AP.V_INVOICES p ON p.INVOICE_NUMBER = i.INVOICE_NUMBER AND p.TOTAL = i.TOTAL AND p.RECEIVED_AT < i.RECEIVED_AT
  JOIN AP.V_INVOICE_VENDOR pv ON pv.DOC_ID = p.DOC_ID AND pv.VENDOR_ID = iv.VENDOR_ID
  QUALIFY ROW_NUMBER() OVER (PARTITION BY i.DOC_ID ORDER BY p.RECEIVED_AT) = 1
  UNION ALL
  -- 振込先: differs from the vendor master
  SELECT i.DOC_ID, 'BANK', '振込先', 'HOLD', NULL, 'account_number',
    v.BANK_NAME || ' ' || v.BANK_BRANCH || ' ' || v.ACCOUNT_TYPE || ' ' || v.ACCOUNT_NO,
    COALESCE(i.BANK_NAME, '') || ' ' || COALESCE(i.BANK_BRANCH, '') || ' ' || COALESCE(i.ACCOUNT_TYPE, '') || ' ' || COALESCE(i.ACCOUNT_NO, ''), i.TOTAL,
    '請求書の振込先が取引先マスタと異なります。' || IFF(i.NOTES IS NOT NULL, '請求書の備考：「' || i.NOTES || '」', ''),
    '支払を保留し、取引先マスタに登録済みの連絡先へ電話で確認する（請求書に書かれた連絡先は使わない）。変更が事実なら、届出書を受け取ってからマスタを更新する。'
  FROM AP.V_INVOICES i JOIN AP.V_INVOICE_VENDOR iv ON iv.DOC_ID = i.DOC_ID JOIN AP.VENDORS v ON v.VENDOR_ID = iv.VENDOR_ID
  WHERE COALESCE(i.ACCOUNT_NO, '') <> v.ACCOUNT_NO OR AP.NORM(i.BANK_NAME) <> AP.NORM(v.BANK_NAME) OR AP.NORM(i.BANK_BRANCH) <> AP.NORM(v.BANK_BRANCH)
  UNION ALL
  -- 登録番号: missing, malformed, or not the one in the master
  SELECT i.DOC_ID, 'REG_NO', '登録番号', 'REVIEW', NULL, 'registration_number', v.REGISTRATION_NO, i.REGISTRATION_NO, i.TAX_10 + i.TAX_8,
    CASE WHEN i.REGISTRATION_NO IS NULL THEN '適格請求書発行事業者の登録番号の記載がありません' || IFF(v.REGISTRATION_NO IS NULL, '（取引先マスタにも登録番号がありません）。', '。')
         WHEN NOT REGEXP_LIKE(i.REGISTRATION_NO, 'T[0-9]{13}') THEN '登録番号の形式（T と 13 桁の数字）と一致しません。'
         ELSE '登録番号が取引先マスタと一致しません。' END,
    '取引先に適格請求書発行事業者かどうかを確認する。登録がなければ、仕入税額控除は経過措置の割合になるため、税務の担当と処理を相談する。'
  FROM AP.V_INVOICES i JOIN AP.V_INVOICE_VENDOR iv ON iv.DOC_ID = i.DOC_ID JOIN AP.VENDORS v ON v.VENDOR_ID = iv.VENDOR_ID
  WHERE i.REGISTRATION_NO IS NULL OR NOT REGEXP_LIKE(i.REGISTRATION_NO, 'T[0-9]{13}') OR i.REGISTRATION_NO <> COALESCE(v.REGISTRATION_NO, '')
  UNION ALL
  -- 検収: a PO invoice whose goods have no receipt yet
  SELECT m.DOC_ID, 'RECEIPT', '検収', 'WAIT', NULL, 'lines', '検収の記録', '記録なし', SUM(m.AMOUNT),
    '発注 ' || ANY_VALUE(m.PO_NO) || ' の品目に検収の記録がありません（' || COUNT(*) || ' 行）。',
    '検収が記録されるまで支払処理を待つ。発注部署（' || ANY_VALUE(po.DEPARTMENT) || '）に納品の状況を確認する。'
  FROM AP.V_LINE_MATCH m JOIN AP.PURCHASE_ORDERS po ON po.PO_NO = m.PO_NO
  WHERE m.PO_LINE_NO IS NOT NULL
  GROUP BY m.DOC_ID HAVING SUM(m.RECEIPTS) = 0
  UNION ALL
  -- 数量: billed more than received
  SELECT m.DOC_ID, 'QTY', '数量（検収）', 'REVIEW', m.LINE_NO, 'lines', TO_VARCHAR(m.RECEIVED_QTY), TO_VARCHAR(m.QTY), (m.QTY - m.RECEIVED_QTY) * m.UNIT_PRICE,
    m.ITEM || '：検収 ' || m.RECEIVED_QTY || ' ' || COALESCE(m.UNIT, '') || '（' || TO_CHAR(m.RECEIVED_DATE, 'MM/DD') || '）に対して、請求 ' || m.QTY || ' ' || COALESCE(m.UNIT, '') || '（発注 ' || m.PO_QTY || '）。',
    '未納分は支払わない。取引先に、検収済みの数量での請求書（訂正）を依頼する。'
  FROM AP.V_LINE_MATCH m WHERE m.RECEIPTS > 0 AND m.QTY > m.RECEIVED_QTY
  UNION ALL
  -- 単価（発注）
  SELECT m.DOC_ID, 'PRICE', '単価（発注）', 'REVIEW', m.LINE_NO, 'lines', TO_VARCHAR(m.PO_PRICE), TO_VARCHAR(m.UNIT_PRICE), (m.UNIT_PRICE - m.PO_PRICE) * m.QTY,
    m.ITEM || '：発注 ' || m.PO_NO || ' の単価 ' || TO_CHAR(m.PO_PRICE, '999,999,999') || ' 円に対して、請求の単価は ' || TO_CHAR(m.UNIT_PRICE, '999,999,999') || ' 円。',
    '購買部に単価の合意の有無を確かめ、合意がなければ取引先に訂正の請求書を依頼する。'
  FROM AP.V_LINE_MATCH m WHERE m.PO_PRICE IS NOT NULL AND m.UNIT_PRICE <> m.PO_PRICE
  UNION ALL
  -- 単価（契約）: the contract's price list
  SELECT m.DOC_ID, 'CONTRACT_PRICE', '単価（契約）', 'REVIEW', m.LINE_NO, 'lines', TO_VARCHAR(m.CONTRACT_PRICE), TO_VARCHAR(m.UNIT_PRICE), (m.UNIT_PRICE - m.CONTRACT_PRICE) * m.QTY,
    m.ITEM || '：契約 ' || m.CONTRACT_ID || ' の料金表の単価 ' || TO_CHAR(m.CONTRACT_PRICE, '999,999,999') || ' 円に対して、請求の単価は ' || TO_CHAR(m.UNIT_PRICE, '999,999,999') || ' 円。',
    '契約の価格改定の条項（事前の申し入れと合意）に沿った改定かを、契約の担当部署に確認する。'
  FROM AP.V_LINE_MATCH m WHERE m.CONTRACT_PRICE IS NOT NULL AND m.UNIT_PRICE <> m.CONTRACT_PRICE
  UNION ALL
  -- 税率区分: the item master says another rate (food is 8%)
  SELECT m.DOC_ID, 'TAX_RATE', '税率区分', 'REVIEW', m.LINE_NO, 'lines', m.MASTER_RATE || '%', m.TAX_RATE || '%', ROUND(m.AMOUNT * (m.TAX_RATE - m.MASTER_RATE) / 100),
    m.ITEM || '：品目マスタでは ' || m.MASTER_RATE || '%' || IFF(m.MASTER_RATE = 8, '（軽減税率・飲食料品）', '') || '、請求書では ' || m.TAX_RATE || '%。',
    '取引先に税率の訂正（修正した適格請求書）を依頼する。差額は消費税の額に影響する。'
  FROM AP.V_LINE_MATCH m WHERE m.MASTER_RATE IS NOT NULL AND m.TAX_RATE IS NOT NULL AND m.TAX_RATE <> m.MASTER_RATE
  UNION ALL
  -- 税率ごとの合計: the 10% / 8% bases and taxes printed vs the lines
  SELECT i.DOC_ID, 'TAX_SUM', '税率ごとの合計', 'REVIEW', NULL, IFF(s.B10 <> i.BASE_10 OR FLOOR(i.BASE_10 * 0.1) <> i.TAX_10, 'tax_10', 'tax_8'),
    '10%対象 ' || s.B10 || '・税 ' || FLOOR(s.B10 * 0.1) || ' ／ 8%対象 ' || s.B8 || '・税 ' || FLOOR(s.B8 * 0.08),
    '10%対象 ' || i.BASE_10 || '・税 ' || i.TAX_10 || ' ／ 8%対象 ' || i.BASE_8 || '・税 ' || i.TAX_8,
    (i.TAX_10 + i.TAX_8) - (FLOOR(s.B10 * 0.1) + FLOOR(s.B8 * 0.08)),
    '税率ごとの対象額・消費税額が、明細から計算した値と一致しません。', '明細と合計の行を見直し、取引先に確認する。'
  FROM AP.V_INVOICES i JOIN (
    SELECT DOC_ID, SUM(IFF(TAX_RATE = 10, AMOUNT, 0)) AS B10, SUM(IFF(TAX_RATE = 8, AMOUNT, 0)) AS B8 FROM AP.V_LINES GROUP BY DOC_ID
  ) s ON s.DOC_ID = i.DOC_ID
  WHERE s.B10 <> i.BASE_10 OR s.B8 <> i.BASE_8 OR FLOOR(i.BASE_10 * 0.1) <> i.TAX_10 OR FLOOR(i.BASE_8 * 0.08) <> i.TAX_8
  UNION ALL
  -- 計算: lines -> subtotal -> tax -> total
  SELECT i.DOC_ID, 'ARITH', '計算', 'REVIEW', NULL, 'total',
    '明細の合計 ' || s.SUM_AMOUNT || '・税込 ' || (i.SUBTOTAL + i.TAX_10 + i.TAX_8), '小計 ' || i.SUBTOTAL || '・合計 ' || i.TOTAL, i.TOTAL - (s.SUM_AMOUNT + i.TAX_10 + i.TAX_8),
    '明細・小計・消費税・合計の計算が合いません' || IFF(s.BAD_LINES > 0, '（数量×単価と金額が合わない行が ' || s.BAD_LINES || ' 行）', '') || '。',
    '読み取りの誤りでないかを書類で確かめ、誤りなら修正する。請求書の誤りなら取引先に確認する。'
  FROM AP.V_INVOICES i JOIN (
    SELECT DOC_ID, SUM(AMOUNT) AS SUM_AMOUNT, COUNT_IF(QTY * UNIT_PRICE <> AMOUNT) AS BAD_LINES FROM AP.V_LINES GROUP BY DOC_ID
  ) s ON s.DOC_ID = i.DOC_ID
  WHERE s.SUM_AMOUNT <> i.SUBTOTAL OR i.SUBTOTAL + i.TAX_10 + i.TAX_8 <> i.TOTAL OR s.BAD_LINES > 0;

  issues := SQLROWCOUNT;

  -- Passed checks, so the screen can list what was looked at
  INSERT INTO AP.CHECK_RESULTS (DOC_ID, CHECK_CODE, CHECK_NAME, SEVERITY, EVIDENCE)
  WITH applicable AS (
    SELECT i.DOC_ID, k.CODE, k.NAME, k.ORD, k.EVIDENCE
    FROM AP.V_INVOICES i
    CROSS JOIN (SELECT $1 AS CODE, $2 AS NAME, $3 AS ORD, $4 AS SCOPE, $5 AS EVIDENCE FROM VALUES
      ('VENDOR', '取引先', 1, 'ALL', '取引先マスタに登録あり'),
      ('DUPLICATE', '二重請求', 2, 'ALL', '同じ請求書番号・金額の受領なし'),
      ('BANK', '振込先', 3, 'ALL', '取引先マスタの振込先と一致'),
      ('REG_NO', '登録番号', 4, 'ALL', '登録番号の記載あり・マスタと一致'),
      ('RECEIPT', '検収', 5, 'PO', '検収の記録あり'),
      ('QTY', '数量（検収）', 6, 'PO', '請求数量は検収数量の範囲内'),
      ('PRICE', '単価（発注）', 7, 'PO', '発注の単価と一致'),
      ('CONTRACT_PRICE', '単価（契約）', 8, 'CONTRACT', '契約の料金表の単価と一致'),
      ('TAX_RATE', '税率区分', 9, 'ALL', '品目マスタの税率と一致'),
      ('TAX_SUM', '税率ごとの合計', 10, 'ALL', '税率ごとの対象額・税額が明細と一致'),
      ('ARITH', '計算', 11, 'ALL', '明細・小計・税・合計の計算が一致')) k
    WHERE k.SCOPE = 'ALL'
      OR (k.SCOPE = 'PO' AND EXISTS (SELECT 1 FROM AP.V_LINE_MATCH m WHERE m.DOC_ID = i.DOC_ID AND m.PO_LINE_NO IS NOT NULL))
      OR (k.SCOPE = 'CONTRACT' AND EXISTS (SELECT 1 FROM AP.V_LINE_MATCH m WHERE m.DOC_ID = i.DOC_ID AND m.CONTRACT_PRICE IS NOT NULL))
  )
  SELECT a.DOC_ID, a.CODE, a.NAME, 'OK', a.EVIDENCE
  FROM applicable a
  WHERE NOT EXISTS (SELECT 1 FROM AP.CHECK_RESULTS r WHERE r.DOC_ID = a.DOC_ID AND r.CHECK_CODE = a.CODE);

  UPDATE AP.CHECK_RESULTS SET CHECKED_AT = CURRENT_TIMESTAMP()::TIMESTAMP_NTZ WHERE CHECKED_AT IS NULL;
  RETURN issues || ' issues';
END;
$$;

CALL AP.RUN_CHECKS();

-- ---------------------------------------------------------------------------
-- Views the app reads
-- ---------------------------------------------------------------------------
-- One row per received document, with its status (対象外 / 承認済 / 保留 / 差し戻し / 支払保留 / 要確認 / 検収待ち / 照合OK)
CREATE OR REPLACE VIEW AP.V_DOC_STATUS AS
WITH sev AS (
  SELECT DOC_ID,
    MAX(CASE SEVERITY WHEN 'HOLD' THEN 3 WHEN 'REVIEW' THEN 2 WHEN 'WAIT' THEN 1 ELSE 0 END) AS WORST,
    COUNT_IF(SEVERITY <> 'OK') AS ISSUES,
    LISTAGG(DISTINCT IFF(SEVERITY <> 'OK', CHECK_NAME, NULL), '・') AS ISSUE_NAMES
  FROM AP.CHECK_RESULTS GROUP BY DOC_ID
)
SELECT r.DOC_ID, r.FILE_NAME, r.RECEIVED_AT, r.CHANNEL, r.SENDER, t.DOC_TYPE, p.PAGES,
  i.INVOICE_NUMBER, i.INVOICE_DATE, i.DUE_DATE, i.TOTAL, i.TAX_10 + i.TAX_8 AS TAX, i.PO_NO,
  v.VENDOR_ID, COALESCE(v.VENDOR_NAME, i.VENDOR_NAME) AS VENDOR_NAME, v.PAY_RUN, k.CONTRACT_ID,
  COALESCE(s.WORST, 0) AS WORST, COALESCE(s.ISSUES, 0) AS ISSUES, s.ISSUE_NAMES,
  d.DECISION, d.COMMENT AS DECISION_COMMENT, d.DECIDED_BY, d.DECIDED_AT,
  CASE
    WHEN t.DOC_TYPE <> '請求書' THEN '対象外'
    WHEN d.DECISION = '承認' THEN '承認済'
    WHEN d.DECISION IN ('保留', '差し戻し') THEN d.DECISION
    WHEN s.WORST = 3 THEN '支払保留'
    WHEN s.WORST = 2 THEN '要確認'
    WHEN s.WORST = 1 THEN '検収待ち'
    ELSE '照合OK' END AS STATUS
FROM DOCS.INBOX_REGISTER r
JOIN DOCS.DOC_TYPES t ON t.DOC_ID = r.DOC_ID
LEFT JOIN DOCS.DOC_PAGES p ON p.FILE_NAME = r.FILE_NAME
LEFT JOIN AP.V_INVOICES i ON i.DOC_ID = r.DOC_ID
LEFT JOIN AP.V_INVOICE_VENDOR iv ON iv.DOC_ID = r.DOC_ID
LEFT JOIN AP.VENDORS v ON v.VENDOR_ID = iv.VENDOR_ID
LEFT JOIN AP.CONTRACTS k ON k.VENDOR_ID = v.VENDOR_ID
LEFT JOIN sev s ON s.DOC_ID = r.DOC_ID
LEFT JOIN AP.DECISIONS d ON d.DOC_ID = r.DOC_ID;

-- Journal entry draft (仕訳案): debit by account of the matched item, input VAT per rate, credit 買掛金
CREATE OR REPLACE VIEW AP.V_JOURNAL AS
SELECT m.DOC_ID, 1 AS ORD, '借方' AS SIDE, COALESCE(m.ACCOUNT, v.DEFAULT_ACCOUNT) AS ACCOUNT, SUM(m.AMOUNT) AS AMOUNT,
  LISTAGG(DISTINCT m.ITEM, '、') WITHIN GROUP (ORDER BY m.ITEM) AS MEMO
FROM AP.V_LINE_MATCH m JOIN AP.VENDORS v ON v.VENDOR_ID = m.VENDOR_ID
GROUP BY m.DOC_ID, COALESCE(m.ACCOUNT, v.DEFAULT_ACCOUNT)
UNION ALL
SELECT DOC_ID, 2, '借方', '仮払消費税（10%）', TAX_10, '10%対象 ' || TO_CHAR(BASE_10, '999,999,999') || ' 円' FROM AP.V_INVOICES WHERE TAX_10 > 0
UNION ALL
SELECT DOC_ID, 3, '借方', '仮払消費税（8%）', TAX_8, '8%対象 ' || TO_CHAR(BASE_8, '999,999,999') || ' 円' FROM AP.V_INVOICES WHERE TAX_8 > 0
UNION ALL
SELECT i.DOC_ID, 4, '貸方', '買掛金', i.TOTAL, v.VENDOR_NAME
FROM AP.V_INVOICES i JOIN AP.V_INVOICE_VENDOR iv ON iv.DOC_ID = i.DOC_ID JOIN AP.VENDORS v ON v.VENDOR_ID = iv.VENDOR_ID;

SELECT STATUS, COUNT(*) AS DOCS, SUM(TOTAL) AS AMOUNT FROM AP.V_DOC_STATUS GROUP BY STATUS ORDER BY DOCS DESC;
SELECT DOC_ID, CHECK_NAME, SEVERITY, EXPECTED, ACTUAL, AMOUNT_IMPACT FROM AP.CHECK_RESULTS WHERE SEVERITY <> 'OK' ORDER BY DOC_ID;
