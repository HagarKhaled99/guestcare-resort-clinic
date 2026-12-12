-- =====================================================================================================
-- Demo data, corrected (Dec 2026): the clinic works in two periods – 09:00–11:00 and 18:00–20:00 (clinic_settings,
-- V15) – with ONE doctor, so the demo data must follow the doctor's real day:
--   * every booking and follow-up is inside a 30-minute slot of those hours, one patient per slot;
--   * walk-in visits are inside the hours too; only emergency visits (an emergency report came first) are outside;
--   * the staff is one doctor and three nurses (morning, evening, night shift).
-- V900 is not edited (it may already be applied on Neon: Flyway checksum). Only the TIME of day changes here –
-- the dates stay as V900 made them. Synthetic data only.
-- =====================================================================================================

-- ---------- Visits (encounters): walk-ins inside the clinic hours ----------
-- Kept outside the hours because an emergency report came first (the doctor was called):
--   Dmitri Volkov 17:25 (chest pain), Mahmoud Fathy 12:10 (coral cut), Hans Becker 15:20 (heat), Giulia Rossi 20:15 (allergy).
UPDATE encounters SET visit_datetime = CAST(CAST(visit_datetime AS DATE) AS TIMESTAMP) + INTERVAL '1120' MINUTE
 WHERE complaint = 'Itchy red rash on both forearms after a massage in the hotel spa';
UPDATE encounters SET visit_datetime = CAST(CAST(visit_datetime AS DATE) AS TIMESTAMP) + INTERVAL '1100' MINUTE
 WHERE complaint = 'Burn on the back of the left hand from hot oil in the kitchen';
UPDATE encounters SET visit_datetime = CAST(CAST(visit_datetime AS DATE) AS TIMESTAMP) + INTERVAL '1115' MINUTE
 WHERE complaint = 'Dressing change, burn on the left hand';
UPDATE encounters SET visit_datetime = CAST(CAST(visit_datetime AS DATE) AS TIMESTAMP) + INTERVAL '640' MINUTE
 WHERE complaint = 'Sore throat and dry cough for three days';
UPDATE encounters SET visit_datetime = CAST(CAST(visit_datetime AS DATE) AS TIMESTAMP) + INTERVAL '550' MINUTE
 WHERE complaint = 'Wheezing and short of breath at night, the inhaler is empty';
UPDATE encounters SET visit_datetime = CAST(CAST(visit_datetime AS DATE) AS TIMESTAMP) + INTERVAL '550' MINUTE
 WHERE complaint = 'Strong pain in the right side, going down to the groin, since 5 a.m.';
UPDATE encounters SET visit_datetime = CAST(CAST(visit_datetime AS DATE) AS TIMESTAMP) + INTERVAL '615' MINUTE
 WHERE complaint = 'Jellyfish sting on the left leg, burning pain';
UPDATE encounters SET visit_datetime = CAST(CAST(visit_datetime AS DATE) AS TIMESTAMP) + INTERVAL '1090' MINUTE
 WHERE complaint = 'Painful red skin on the back and shoulders after a day on the boat';
UPDATE encounters SET visit_datetime = CAST(CAST(visit_datetime AS DATE) AS TIMESTAMP) + INTERVAL '1120' MINUTE
 WHERE complaint = 'Twisted the right ankle getting off the snorkelling boat';
UPDATE encounters SET visit_datetime = CAST(CAST(visit_datetime AS DATE) AS TIMESTAMP) + INTERVAL '555' MINUTE
 WHERE complaint = 'Headache; his own monitor shows blood pressure 175/100';
UPDATE encounters SET visit_datetime = CAST(CAST(visit_datetime AS DATE) AS TIMESTAMP) + INTERVAL '590' MINUTE
 WHERE complaint = 'Nausea and mild dizziness, 22 weeks pregnant';

-- ---------- Follow-ups planned at a visit, and bookings: one per 30-minute slot inside the hours ----------
UPDATE follow_ups SET appointment_time = '18:30',
       booked_slot = CASE WHEN booked_slot IS NULL THEN NULL ELSE CAST(appointment_date AS VARCHAR) || 'T18:30' END
 WHERE reason = 'Change the dressing and check the burn';
UPDATE follow_ups SET appointment_time = '18:00',
       booked_slot = CASE WHEN booked_slot IS NULL THEN NULL ELSE CAST(appointment_date AS VARCHAR) || 'T18:00' END
 WHERE reason = 'Check the throat';
UPDATE follow_ups SET appointment_time = '10:30',
       booked_slot = CASE WHEN booked_slot IS NULL THEN NULL ELSE CAST(appointment_date AS VARCHAR) || 'T10:30' END
 WHERE reason = 'Check the wrist and the X-ray result';
UPDATE follow_ups SET appointment_time = '19:30',
       booked_slot = CASE WHEN booked_slot IS NULL THEN NULL ELSE CAST(appointment_date AS VARCHAR) || 'T19:30' END
 WHERE reason = 'Check the pain and the urine test';
UPDATE follow_ups SET appointment_time = '10:00',
       booked_slot = CASE WHEN booked_slot IS NULL THEN NULL ELSE CAST(appointment_date AS VARCHAR) || 'T10:00' END
 WHERE reason = 'Check the ear';
UPDATE follow_ups SET appointment_time = '18:00',
       booked_slot = CASE WHEN booked_slot IS NULL THEN NULL ELSE CAST(appointment_date AS VARCHAR) || 'T18:00' END
 WHERE reason = 'The eye is still a little red';
UPDATE follow_ups SET appointment_time = '18:00',
       booked_slot = CASE WHEN booked_slot IS NULL THEN NULL ELSE CAST(appointment_date AS VARCHAR) || 'T18:00' END
 WHERE reason = 'Blood pressure was high on the home monitor';
UPDATE follow_ups SET appointment_time = '18:30',
       booked_slot = CASE WHEN booked_slot IS NULL THEN NULL ELSE CAST(appointment_date AS VARCHAR) || 'T18:30' END
 WHERE reason = 'Look at the sting again';

-- ---------- Staff: one doctor, three nurses (password 1234, like the other demo accounts) ----------
INSERT INTO users (full_name, username, password_hash, role) VALUES
    ('Nurse Salma Adel',    'nurse2', '$2a$10$0smkXhpMtYReG3TrBI/FNe.VDZSQat4B6NEiW5hJiFHxRMNsMtQHu', 'NURSE'),
    ('Nurse Rania Mostafa', 'nurse3', '$2a$10$0smkXhpMtYReG3TrBI/FNe.VDZSQat4B6NEiW5hJiFHxRMNsMtQHu', 'NURSE');

-- Emergencies are handled by the nurse on shift: Mona Ali (morning, until 16:00), Salma Adel (evening, 16:00–22:00),
-- Rania Mostafa (night, 22:00–08:00).
UPDATE emergency_alerts SET reported_by = (SELECT id FROM users WHERE username = 'nurse2'), reporter_name = 'Nurse Salma Adel'
 WHERE reporter_role = 'NURSE' AND EXTRACT(HOUR FROM created_at) BETWEEN 16 AND 21 AND created_at < CURRENT_DATE;
UPDATE emergency_alerts SET reported_by = (SELECT id FROM users WHERE username = 'nurse3'), reporter_name = 'Nurse Rania Mostafa'
 WHERE reporter_role = 'NURSE' AND (EXTRACT(HOUR FROM created_at) >= 22 OR EXTRACT(HOUR FROM created_at) < 8) AND created_at < CURRENT_DATE;
UPDATE emergency_alerts SET reviewed_by = (SELECT id FROM users WHERE username = 'nurse2')
 WHERE reviewed_by IS NOT NULL AND EXTRACT(HOUR FROM created_at) BETWEEN 16 AND 21 AND created_at < CURRENT_DATE;
UPDATE emergency_alerts SET reviewed_by = (SELECT id FROM users WHERE username = 'nurse3')
 WHERE reviewed_by IS NOT NULL AND (EXTRACT(HOUR FROM created_at) >= 22 OR EXTRACT(HOUR FROM created_at) < 8) AND created_at < CURRENT_DATE;
