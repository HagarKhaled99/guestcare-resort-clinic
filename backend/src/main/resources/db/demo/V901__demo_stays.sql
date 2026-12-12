-- Demo stays (owner: Hagar) – fills guest_stays (V13) for the demo guests of V900. SYNTHETIC data only.
-- Works on PostgreSQL (Neon) and on H2 in PostgreSQL mode. Turned off with FLYWAY_LOCATIONS=classpath:db/migration.

-- 1) Every guest in a room now has an open stay (checked in at 14:00 on the arrival day)
INSERT INTO guest_stays (patient_id, room_account_id, room, hotel, arrival_date, planned_departure, checked_in_at)
SELECT u.patient_id, u.id, UPPER(u.username), COALESCE(p.place_of_stay, 'Unknown hotel'),
       COALESCE(p.arrival_date, CURRENT_DATE), COALESCE(u.check_out_date, p.departure_date, CURRENT_DATE),
       CAST(COALESCE(p.arrival_date, CURRENT_DATE) AS TIMESTAMP) + INTERVAL '840' MINUTE
FROM users u
JOIN patients p ON p.id = u.patient_id
WHERE u.role = 'PATIENT' AND u.phone_number IS NULL AND u.active = TRUE
  AND NOT EXISTS (SELECT 1 FROM guest_stays s WHERE s.patient_id = u.patient_id AND s.checked_out_at IS NULL);

-- 2) Guests who already left (Dmitri Volkov, Claire Dubois, Thomas Wright): closed stays, checked out at 11:00
INSERT INTO guest_stays (patient_id, room_account_id, room, hotel, arrival_date, planned_departure,
                         checked_in_at, checked_out_at, check_out_type)
SELECT p.id,
       (SELECT u.id FROM users u WHERE u.username = LOWER(
            CASE p.place_of_stay WHEN 'Sunrise Resort' THEN 'SR-' WHEN 'Coral Bay Hotel' THEN 'CB-' ELSE 'DR-' END || p.room)),
       CASE p.place_of_stay WHEN 'Sunrise Resort' THEN 'SR-' WHEN 'Coral Bay Hotel' THEN 'CB-' ELSE 'DR-' END || p.room,
       p.place_of_stay, p.arrival_date, p.departure_date,
       CAST(p.arrival_date AS TIMESTAMP) + INTERVAL '840' MINUTE,
       CAST(p.departure_date AS TIMESTAMP) + INTERVAL '660' MINUTE,
       'HOTEL'
FROM patients p
WHERE p.patient_type = 'GUEST' AND p.departure_date < CURRENT_DATE AND p.room IS NOT NULL
  AND p.place_of_stay IN ('Sunrise Resort', 'Coral Bay Hotel', 'Desert Rose Hotel')
  AND NOT EXISTS (SELECT 1 FROM guest_stays s WHERE s.patient_id = p.id);

-- 3) A returning guest: Anna Müller was here last year too (same patient record, second stay row)
INSERT INTO guest_stays (patient_id, room_account_id, room, hotel, arrival_date, planned_departure,
                         checked_in_at, checked_out_at, check_out_type)
SELECT p.id, NULL, 'SR-118', 'Sunrise Resort', CURRENT_DATE - 380, CURRENT_DATE - 366,
       CAST(CURRENT_DATE - 380 AS TIMESTAMP) + INTERVAL '900' MINUTE,
       CAST(CURRENT_DATE - 368 AS TIMESTAMP) + INTERVAL '600' MINUTE, 'EARLY'
FROM patients p WHERE p.full_name = 'Anna Müller';
