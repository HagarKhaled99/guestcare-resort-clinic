-- Patient registration (clinical feedback, Dec 2026)
--  * "Gender" is shown and stored on its own (optional). The biological sex (sex column) stays – it is clinically
--    needed (doses, reference values, pregnancy questions) and is labelled "Sex (biological, for clinical use)".
--  * Patient type: hotel GUEST, resort STAFF, or NON_GUEST – a person staying nearby (own accommodation or address,
--    no hotel room account).
ALTER TABLE patients ADD COLUMN gender VARCHAR(30);

-- The old CHECK (GUEST, STAFF) has no fixed name (PostgreSQL and H2 name it differently), so the column is rebuilt:
-- new column -> copy -> drop the old column (its CHECK goes with it) -> rename -> new CHECK.
ALTER TABLE patients ADD COLUMN patient_kind VARCHAR(12) DEFAULT 'GUEST' NOT NULL;
UPDATE patients SET patient_kind = patient_type;
ALTER TABLE patients DROP COLUMN patient_type;
ALTER TABLE patients RENAME COLUMN patient_kind TO patient_type;
ALTER TABLE patients ADD CONSTRAINT patients_patient_type_check CHECK (patient_type IN ('GUEST', 'STAFF', 'NON_GUEST'));
