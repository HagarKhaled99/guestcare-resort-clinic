-- Clinic settings (clinical feedback, Dec 2026): one row.
--  * Working hours: the clinic may open in two periods (e.g. two hours in the morning and two in the evening).
--    Patients can only book inside them; emergencies can be reported at any time.
--  * The doctor's phone for the "Call the doctor" button of the emergency page (synthetic demo number).
CREATE TABLE clinic_settings (
    id            INT          PRIMARY KEY CHECK (id = 1),
    doctor_name   VARCHAR(100) NOT NULL,
    doctor_phone  VARCHAR(30)  NOT NULL,
    morning_start TIME         NOT NULL,
    morning_end   TIME         NOT NULL,
    evening_start TIME,
    evening_end   TIME,
    updated_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (morning_start < morning_end),
    CHECK ((evening_start IS NULL AND evening_end IS NULL) OR (evening_start < evening_end AND morning_end <= evening_start))
);

INSERT INTO clinic_settings (id, doctor_name, doctor_phone, morning_start, morning_end, evening_start, evening_end)
VALUES (1, 'Dr. Mena', '+20 1000000001', '09:00', '11:00', '18:00', '20:00');
