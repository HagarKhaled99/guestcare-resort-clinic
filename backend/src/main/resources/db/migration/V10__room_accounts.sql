-- Room-based guest login (doctor's feedback, P1). Owner: Hagar.
-- Every hotel room has ONE permanent account: username = room ID (hotel code + room, e.g. "sr-214").
-- Check-in: the nurse links the guest (patient_id) and sets a password.
-- Check-out (or the day after check_out_date): account inactive, patient_id back to NULL, password cleared.
ALTER TABLE users ADD COLUMN active BOOLEAN DEFAULT TRUE NOT NULL;
ALTER TABLE users ADD COLUMN check_out_date DATE;

-- Room accounts of the demo hotels ('!' is not a BCrypt hash, so no password matches while the room is empty)
INSERT INTO users (full_name, username, password_hash, role, active) VALUES
    ('Room SR-214', 'sr-214', '!', 'PATIENT', FALSE),
    ('Room SR-220', 'sr-220', '!', 'PATIENT', FALSE),
    ('Room SR-412', 'sr-412', '!', 'PATIENT', FALSE),
    ('Room CB-108', 'cb-108', '!', 'PATIENT', FALSE),
    ('Room CB-119', 'cb-119', '!', 'PATIENT', FALSE),
    ('Room DR-101', 'dr-101', '!', 'PATIENT', FALSE);

-- Demo: Anna Müller is checked in to room SR-214 with password 1234 (BCrypt) for one year (demo)
UPDATE users
SET full_name = 'Anna Müller',
    patient_id = (SELECT id FROM patients WHERE full_name = 'Anna Müller'),
    password_hash = '$2a$10$0smkXhpMtYReG3TrBI/FNe.VDZSQat4B6NEiW5hJiFHxRMNsMtQHu',
    active = TRUE,
    check_out_date = CURRENT_DATE + INTERVAL '365' DAY
WHERE username = 'sr-214';
