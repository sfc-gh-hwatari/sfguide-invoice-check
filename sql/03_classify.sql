-- 請求書チェック (Live): what kind of document is each file in the AP inbox?
-- AI_CLASSIFY reads each PDF on the stage (document input is a preview feature) and picks one type.
-- Only 請求書 go on to AI_EXTRACT (04_extract.sql); 見積書 and 納品書 sent to the AP inbox by
-- mistake are shown as 対象外. Runs once in setup (under a minute for the 39 files).
--   snow sql -c <connection> -f sql/03_classify.sql
USE ROLE INVOICE_CHECK_APP_ROLE;
USE WAREHOUSE INVOICE_CHECK_WH;
USE DATABASE INVOICE_CHECK_DB;

CREATE OR REPLACE TABLE DOCS.DOC_TYPES AS
SELECT
  r.DOC_ID,
  r.FILE_NAME,
  AI_CLASSIFY(
    TO_FILE('@DOCS.INBOX', r.FILE_NAME),
    [
      {'label': '請求書', 'description': 'invoice: requests payment for goods or services delivered'},
      {'label': '見積書', 'description': 'quotation: proposes prices before an order is placed'},
      {'label': '納品書', 'description': 'delivery note: lists goods delivered, without a payment request'},
      {'label': '契約書', 'description': 'contract or agreement between two companies'},
      {'label': 'その他', 'description': 'anything else'}
    ],
    {'task_description': 'Classify this Japanese business document received by accounts payable by its type.'}
  ):labels[0]::STRING AS DOC_TYPE,
  CURRENT_TIMESTAMP() AS CLASSIFIED_AT
FROM DOCS.INBOX_REGISTER r;

SELECT DOC_TYPE, COUNT(*) AS DOCS FROM DOCS.DOC_TYPES GROUP BY DOC_TYPE ORDER BY DOCS DESC;
