-- The patient fills in the intake form in the app, in their own language (clinical feedback, Dec 2026).
-- Such a form waits for the clinic: a nurse or the doctor reviews it with the patient and only then are the allergies,
-- illnesses and medicines copied to the patient record. The signed paper form stays for the legal file.
ALTER TABLE intake_forms ADD COLUMN submitted_by_patient BOOLEAN DEFAULT FALSE NOT NULL;
ALTER TABLE intake_forms ADD COLUMN verified_by BIGINT REFERENCES users (id);
ALTER TABLE intake_forms ADD COLUMN verified_at TIMESTAMP;
