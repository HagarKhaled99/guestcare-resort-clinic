-- =====================================================================================================
-- Demo data, corrected (Dec 2026): emergency reports go straight to the doctor – the nurse does not triage.
--   * Hans Becker's report that was waiting for the nurse is now waiting for the doctor (SENT);
--   * the "not an emergency" answer to Emily Clarke came from the doctor, not from the nurse;
--   * the other reports have no nurse approval any more.
-- V900/V902 are not edited (they may already be applied on Neon: Flyway checksum). Synthetic data only.
-- =====================================================================================================
UPDATE emergency_alerts SET status = 'SENT' WHERE status = 'PENDING_REVIEW';

UPDATE emergency_alerts SET reviewed_by = (SELECT id FROM users WHERE username = 'doctor')
 WHERE status = 'DECLINED';

UPDATE emergency_alerts SET reviewed_by = NULL, reviewed_at = NULL
 WHERE status <> 'DECLINED';
