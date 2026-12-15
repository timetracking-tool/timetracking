-- 001: receipt uploads for expense reports
-- Target: a NON-PRODUCTION copy of Timetrax. Review before running.
--
-- Reuses the legacy ExpenseReceipts table (ExpenseId = ExpenseHeader.exh_ID) so any
-- existing rows are kept. FileFullPath holds the storage key of the file.
-- Adds the columns the new app needs and the keys the table never had.

SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF COL_LENGTH('dbo.ExpenseReceipts', 'ContentType') IS NULL
  ALTER TABLE dbo.ExpenseReceipts ADD ContentType varchar(100) NULL;   -- sniffed MIME type
IF COL_LENGTH('dbo.ExpenseReceipts', 'FileSize') IS NULL
  ALTER TABLE dbo.ExpenseReceipts ADD FileSize int NULL;               -- bytes
IF COL_LENGTH('dbo.ExpenseReceipts', 'Sha256') IS NULL
  ALTER TABLE dbo.ExpenseReceipts ADD Sha256 char(64) NULL;            -- duplicate check

-- Phone file names can be non-ASCII.
ALTER TABLE dbo.ExpenseReceipts ALTER COLUMN FileName nvarchar(500) NULL;

-- The table has no primary key today.
IF NOT EXISTS (SELECT 1 FROM sys.key_constraints WHERE parent_object_id = OBJECT_ID('dbo.ExpenseReceipts') AND type = 'PK')
  ALTER TABLE dbo.ExpenseReceipts ADD CONSTRAINT PK_ExpenseReceipts PRIMARY KEY CLUSTERED (ReceiptId);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.ExpenseReceipts') AND name = 'IX_ExpenseReceipts_ExpenseId')
  CREATE INDEX IX_ExpenseReceipts_ExpenseId ON dbo.ExpenseReceipts (ExpenseId);

-- No foreign key to ExpenseHeader: exh_ID is an IDENTITY but not a declared key
-- (the PK is exh_ProjectID, exh_ResourceID, exh_FromDate). Add one once exh_ID is unique-keyed.

COMMIT;

-- Check before running (read-only): rows that point at a missing report.
-- SELECT r.ReceiptId, r.ExpenseId FROM dbo.ExpenseReceipts r
-- LEFT JOIN dbo.ExpenseHeader h ON h.exh_ID = r.ExpenseId WHERE h.exh_ID IS NULL;
