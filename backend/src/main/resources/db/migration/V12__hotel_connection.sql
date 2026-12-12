-- Hotel connection (owner: Hagar). The hotel, not the clinic, opens and closes the guests' room logins:
-- when the hotel checks a guest in, its system calls /api/hotel/check-in and the clinic links the guest
-- to the room account automatically (doctors and nurses can only look at the rooms).
-- 1) New role HOTEL for the hotel's system account. The CHECK from V3 is replaced.
ALTER TABLE users DROP CONSTRAINT users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('DOCTOR', 'NURSE', 'PATIENT', 'HOTEL'));

-- 2) The hotels' system account (demo password 1234, BCrypt – change it before real use).
INSERT INTO users (full_name, username, password_hash, role) VALUES
    ('Hotel front desk', 'hotel', '$2a$10$0smkXhpMtYReG3TrBI/FNe.VDZSQat4B6NEiW5hJiFHxRMNsMtQHu', 'HOTEL');
