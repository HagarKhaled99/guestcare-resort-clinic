-- Clinical feedback (Dec 2026): the nurse does not approve or decline emergency reports any more.
-- Every report – nurse, patient or guest – goes straight to the doctor, and only the doctor may answer
-- "not an emergency". Reports that were still waiting for the nurse are sent to the doctor now.
-- (The status value PENDING_REVIEW stays allowed by the V6 check so old rows never break.)
UPDATE emergency_alerts SET status = 'SENT' WHERE status = 'PENDING_REVIEW';
