-- 請求書チェック (Live): remove everything sql/00-06 and `snow app deploy` created. Run top to bottom:
--   snow sql -c <connection> -f sql/cleanup.sql
-- Drops only objects named INVOICE_CHECK_*. The grants to the roles go away with the roles.

USE ROLE ACCOUNTADMIN;
-- The App Runtime app (created by `snow app deploy`); its artifact repository and code stage are in
-- INVOICE_CHECK_DB.APP and are dropped with the database.
DROP APPLICATION SERVICE IF EXISTS INVOICE_CHECK_DB.APP.INVOICE_CHECK_APP;
DROP DATABASE IF EXISTS INVOICE_CHECK_DB;
DROP WAREHOUSE IF EXISTS INVOICE_CHECK_WH;

-- The app's roles.
DROP ROLE IF EXISTS INVOICE_CHECK_VIEWER;
DROP ROLE IF EXISTS INVOICE_CHECK_APP_ROLE;

SHOW DATABASES LIKE 'INVOICE_CHECK%';
SHOW WAREHOUSES LIKE 'INVOICE_CHECK%';
SHOW ROLES LIKE 'INVOICE_CHECK%';
