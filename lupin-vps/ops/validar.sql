-- Validate a private snapshot, never a live database.
PRAGMA trusted_schema=OFF;
SELECT CASE WHEN
  (SELECT count(*) FROM sqlite_schema
    WHERE type='table' AND name IN ('accounts','shops','products','orders','sessions','audit'))=6
  AND EXISTS(SELECT 1 FROM accounts WHERE id='root' AND role='admin')
  AND NOT EXISTS(SELECT 1 FROM sessions)
  AND NOT EXISTS(SELECT 1 FROM pragma_foreign_key_check)
  AND (SELECT group_concat(integrity_check) FROM pragma_integrity_check)='ok'
THEN 'ok' ELSE 'error' END;
