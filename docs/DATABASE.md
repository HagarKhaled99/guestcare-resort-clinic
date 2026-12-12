# GuestCare database

The diagram is in [database-diagram.drawio](database-diagram.drawio). Open it in <https://app.diagrams.net> (File → Open from → Device) or in the draw.io app / the VS Code "Draw.io Integration" extension.

The tables are made by the Flyway migrations in `backend/src/main/resources/db/migration` (V1–V13). The demo data comes from `db/demo` (V900, V901). Each table has a Java class (`@Entity`) with the name shown under the table name in the diagram.

## The four parts

| Colour | Part | Tables |
|---|---|---|
| Blue | People and logins | `users`, `patients`, `guest_stays`, `password_reset_requests` |
| Green | Clinical record | `encounters`, `vital_signs`, `prescriptions`, `classifications`, `follow_ups`, `intake_forms` |
| Yellow | Pharmacy | `medications`, `medication_batches`, `stock_movements` |
| Red | Emergencies | `emergency_alerts` |

## What each table is for

- **users**: every login.
  - Doctor, nurse and the hotel's system account.
  - Room logins: one per room, e.g. `sr-214`.
  - Employee logins: the phone number is the username.
  - Hotel receptions: `hotel_code` (SR, CB, DR) – each reception only works on its own hotel's rooms; `hotel` (no code) is the resort's central system (V14).
  - A room login points to the guest in the room now (`patient_id`). That link is cleared at check-out, so the next guest starts clean.
- **patients**: the medical record of a person. **Never deleted.**
  - `patient_type`: GUEST (hotel), STAFF (resort employee) or NON_GUEST (staying nearby – stay place name or address, no room account) (V16).
  - `sex` (FEMALE / MALE) is shown as "Gender" in the app.
  - A guest who comes back is the same patient.
  - The hotel's check-in matches returning guests by name and date of birth.
- **guest_stays**: one row per hotel stay.
  - Room, hotel, arrival date, planned departure.
  - When the guest was checked in and checked out, and how they left.
  - This is where checked-out guests are kept.
- **password_reset_requests**: "Forgot password?" requests waiting for the doctor or the nurse.
- **encounters**: one visit: complaint, examination, diagnosis and treatment.
  - Each visit has one row of **vital_signs** (1 : 1) and may have several **prescriptions**.
  - Every visit has one case type in **classifications** (used by the monthly statistics).
- **follow_ups**: planned visits and the patients' own bookings.
  - A follow-up can be planned at a visit (`encounter_id`).
  - It can be completed by a later visit (`encounters.follow_up_id`).
  - A missed one that is booked again keeps a pointer to the new booking (`rebooked_as`).
- **intake_forms**: the signed patient form, with the answers stored as JSON.
  - `submitted_by_patient`: filled in by the patient in the app; `verified_by` / `verified_at`: reviewed by the nurse or doctor – only then the answers reach the record (V17).
- **clinic_settings**: one row – working hours in one or two periods (patients book only inside them) and the doctor's phone for the emergency "Call the doctor" button (V15).
- **medications** → **medication_batches**: one medicine has many batches, each with its own expiry date and quantity.
  - **stock_movements** records every unit received, dispensed (linked to the prescription) or adjusted, with the user who did it.
- **emergency_alerts**: emergency reports with their status steps. Every report goes straight to the doctor (SENT); only he declines one, and his answer is kept in `nurse_advice` (column name from V6). V19 moved old `PENDING_REVIEW` rows to SENT.
  - `reported_by` is NULL for a guest who reported from the login page without an account.

## Check-in and check-out: nothing is lost

```
hotel check-in                       guest in the room                    hotel check-out (or night job)
──────────────                       ─────────────────                    ──────────────────────────────
patients:     found or created       visits, prescriptions, follow-ups    patients: unchanged (kept for ever)
users (room): patient_id = guest     are saved with patient_id            users (room): patient_id = NULL, inactive
guest_stays:  new row,               guest_stays: open row                guest_stays: same row closed:
              checked_out_at = NULL                                         checked_out_at = now
                                                                            check_out_type = HOTEL | EARLY | AUTOMATIC
```

- **Checked-out guests** are the rows of `guest_stays` with `checked_out_at` set. They're shown in *Patient Records* (filter "Checked out", and the "Hotel stays" list on each record) and returned by `GET /api/stays?status=checked-out`. While a stay is open, the patient's type, hotel, room, arrival and departure belong to the hotel: `PUT /api/patients/{id}` keeps them, and the hotel's departure change (`/api/hotel/rooms/{roomId}/departure`) updates `patients.departure_date` and `guest_stays.planned_departure` at once.
- **Why the patient row is not moved to another table:** visits, prescriptions, follow-ups and intake forms point to `patients.id`.
  - Moving the row would break those links.
  - A returning guest would also become two different people.
  - Instead, the record stays and every stay is added to `guest_stays`.
- **Guests in a room now**: `guest_stays WHERE checked_out_at IS NULL`.
- **Every stay of one patient**: `guest_stays WHERE patient_id = ?`. A returning guest has several rows.

Example query: every checked-out guest with their visits during the stay:

```sql
SELECT p.full_name, s.room, s.arrival_date, s.checked_out_at, s.check_out_type, COUNT(e.id) AS visits
FROM guest_stays s
JOIN patients p        ON p.id = s.patient_id
LEFT JOIN encounters e ON e.patient_id = s.patient_id
                      AND e.visit_datetime BETWEEN s.checked_in_at AND s.checked_out_at
WHERE s.checked_out_at IS NOT NULL
GROUP BY p.full_name, s.room, s.arrival_date, s.checked_out_at, s.check_out_type
ORDER BY s.checked_out_at DESC;
```

### Demo data follows the doctor's day (V902, Dec 2026)
One doctor works 09:00–11:00 and 18:00–20:00 (`clinic_settings`). `db/demo/V902__demo_clinic_hours_and_staff.sql` moves the time of day of the V900 visits and bookings into those hours (one booking per 30-minute slot; the dates stay). Only four emergency visits stay outside the hours, because an emergency report came first. It also adds two nurses, so the staff is one doctor and three nurses: `nurse` (Mona Ali, morning), `nurse2` (Salma Adel, evening) and `nurse3` (Rania Mostafa, night). All passwords are 1234. The evening and night emergency reports are assigned to the nurse on that shift.

### Emergencies go straight to the doctor (V19, V903, Dec 2026)
The nurse no longer approves or declines emergency reports. `V19__emergencies_straight_to_doctor.sql` sets every `PENDING_REVIEW` report to `SENT`. The demo migration `V903__demo_emergencies_to_doctor.sql` does the same for the demo data, makes the doctor the one who answered the declined report, and removes the old nurse approvals (`reviewed_by`, `reviewed_at`).
