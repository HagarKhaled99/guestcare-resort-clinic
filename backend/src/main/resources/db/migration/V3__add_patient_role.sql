-- TA comment 1: patients get a limited account (booking + emergency reporting).
-- 1) Allow the new role PATIENT. The old CHECK from V1 has no fixed name, so we rebuild the column.
ALTER TABLE users ADD COLUMN role_new VARCHAR(10);
UPDATE users SET role_new = role;
ALTER TABLE users DROP COLUMN role;
ALTER TABLE users RENAME COLUMN role_new TO role;
ALTER TABLE users ALTER COLUMN role SET NOT NULL;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('DOCTOR', 'NURSE', 'PATIENT'));

-- 2) A PATIENT user is linked to one patient record.
--    The foreign key to "patients" is added by Menna's V4 (the patients table does not exist yet).
ALTER TABLE users ADD COLUMN patient_id BIGINT;
