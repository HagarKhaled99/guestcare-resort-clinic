-- Hotel front desk per hotel (clinical feedback, Dec 2026). Each hotel's reception signs in with its own account and
-- only sees and changes the rooms of its own hotel (rooms "SR-…", "CB-…", "DR-…"). hotel_code NULL = the resort's
-- central system ("hotel"), which works for all three hotels. HOTEL accounts never see medical records:
-- the /api/hotel endpoints only return rooms, names and dates.
ALTER TABLE users ADD COLUMN hotel_code VARCHAR(2);

-- Demo receptions (password 1234, BCrypt – change before real use)
INSERT INTO users (full_name, username, password_hash, role, hotel_code) VALUES
    ('Sunrise Resort reception',    'sunrise',    '$2a$10$0smkXhpMtYReG3TrBI/FNe.VDZSQat4B6NEiW5hJiFHxRMNsMtQHu', 'HOTEL', 'SR'),
    ('Coral Bay Hotel reception',   'coralbay',   '$2a$10$0smkXhpMtYReG3TrBI/FNe.VDZSQat4B6NEiW5hJiFHxRMNsMtQHu', 'HOTEL', 'CB'),
    ('Desert Rose Hotel reception', 'desertrose', '$2a$10$0smkXhpMtYReG3TrBI/FNe.VDZSQat4B6NEiW5hJiFHxRMNsMtQHu', 'HOTEL', 'DR');
