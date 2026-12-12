# REST API – Resort Clinic System

Base URL: `http://localhost:8080` (local) or the Render address (deployed).
Every endpoint except the **public** ones needs the header `Authorization: Bearer <token>` from `POST /api/auth/login`.
Errors come back as JSON with a readable `message`, e.g. `{"status":409,"message":"The time 2026-12-01 10:00 is already booked. …"}`.

| Method | Path | Who | What | Owner |
|---|---|---|---|---|
| GET | `/api/health` | public | server + database up? | Hagar |
| POST | `/api/auth/login` | public | `{username, password, role}` → `{token, user}` | Hagar |
| GET | `/api/auth/me` | any | the logged-in user | Hagar |
| GET | `/api/auth/room-accounts` | doctor, nurse | every room account: occupied?, guest, check-out date (read only – the hotel opens and closes them) | Hagar |
| GET | `/api/hotel/rooms` | hotel | the same list for the hotel's system (+ `checkInDate`). A hotel reception (`sunrise`, `coralbay`, `desertrose`) only gets its own hotel's rooms; every `/api/hotel/rooms/…` call on another hotel's room → 403 (V14) | Hagar |
| POST | `/api/hotel/check-in` | hotel | `{roomId:"SR-214", guest:{fullName, dateOfBirth, sex, nationality, phone, address?, language?}, arrivalDate, departureDate, password?}` → finds the patient (same name + date of birth) or makes a new record, links it to the room login; no password = temporary one. The phone is required (call-backs and "Forgot password?"). Unknown room → its account is made | Hagar |
| POST | `/api/hotel/rooms/{roomId}/check-out` | hotel | room login off at once, guest link → NULL, password cleared (also automatic the night after the departure day) | Hagar |
| POST | `/api/hotel/rooms/{roomId}/departure` | hotel | `{departureDate}` – stay extended or shortened | Hagar |
| POST | `/api/hotel/rooms/{roomId}/password` | hotel | new temporary room password, shown once (new guest / forgotten at the desk); the guest chooses an own one at the next sign-in | Hagar |
| – | follow-ups: `POST /api/follow-ups`, a follow-up planned in a visit, and `…/reschedule` | doctor, nurse | **only a 30-minute slot inside the clinic hours** (clinic_settings, e.g. 09:00–11:00 and 18:00–20:00) – one doctor; otherwise 400 (Dec 2026). Patient bookings had this rule already | Hagar |
| GET | `/api/hotel/statistics?month=2026-12` | hotel | the hotels' dashboard: exactly the same report as `/api/statistics/monthly` (one calculation in `StatisticsService`) – visits, visits per day, by complaint type / nationality / place of stay / patient type, emergencies, follow-ups, top prescribed medicines. Counts and percentages only (no names, rooms or one guest's diagnosis). A reception also gets `ownHotel`, `ownHotelCases`, `ownHotelByClassification` | Hagar |
| POST | `/api/hotel/employees` | hotel | `{person:{…, phone}, housing?, room?}` → resort employee record + phone-number account `{username, temporaryPassword}` | Hagar |
| POST | `/api/auth/change-password` | any logged-in user | `{currentPassword, newPassword}` (min. 4 characters) → user with `mustChangePassword: false` | Hagar |
| POST | `/api/auth/password-reset-requests` | **public** | `{username, phone, checkInDate}` ("Forgot password?") → 202, always the same message (does not reveal if the user exists or the details were wrong). A room guest must give the phone number they gave the hotel (compared by its last 9 digits, so +49…, 0049… and 0151… all work) and the check-in date (±1 day); otherwise no request is made. A waiting request is closed when the hotel checks the room out or in | Hagar |
| GET | `/api/auth/password-reset-requests` | doctor | waiting requests of **clinic staff** (doctor / nurse) only. The clinic does not handle guest or employee accounts (user decision, Dec 2026); the nurse resets nothing (403) | Hagar |
| POST | `/api/auth/password-reset-requests/{id}/reset` | doctor | temporary 6-digit password for a staff account, shown once; a new one must be chosen at the next sign-in. A guest / employee request → 403 | Hagar |
| GET | `/api/hotel/password-requests` | hotel | waiting requests of **guests and resort employees**. A reception sees only its own hotel's rooms (SR-… for `sunrise`), the central `hotel` account every room; employees: every hotel account. Each has `phone` = the number on record: the reception calls THAT number | Hagar |
| POST | `/api/hotel/password-requests/{id}/reset` | hotel | temporary 6-digit password, shown once. Another hotel's room or a staff account → 403; 409 if the guest has checked out in the meantime | Hagar |
| GET | `/api/stays?status=checked-out` · `?status=current` · `?patientId=7` | doctor, nurse, hotel | hotel stays (table `guest_stays`, V13): opened at check-in, closed at check-out with `checkedOutAt` and `checkOutType` (HOTEL, EARLY, AUTOMATIC); never deleted. See docs/DATABASE.md | Hagar |
| GET | `/api/dashboard` | doctor, nurse | today's encounters, follow-ups today/overdue, pending requests, medication alerts, active emergencies | Hagar |
| GET | `/api/patients?q=` | doctor, nurse | search by name, room, nationality | Menna |
| GET | `/api/patients/{id}` | doctor, nurse | one patient (with calculated `age`) | Menna |
| POST / PUT | `/api/patients`, `/api/patients/{id}` | doctor, nurse | register / edit (no age field; DOB not in the future; phone `+code number`; `language` en/ar/de/it/ru/pl, `arrivalDate`, `departureDate` – departure not before arrival) | Menna |
| GET | `/api/patients/me` | patient | own record | Menna |
| GET | `/api/classifications` | doctor, nurse | dropdown values | Menna |
| POST | `/api/encounters` | doctor | visit ("encounter" in the code) + vital signs + prescriptions (stock ↓) + follow-up | Menna |
| GET | `/api/encounters?date=` or `?from=&to=` | doctor, nurse | encounters of a day, or of a date range (`to` defaults to today; at most one year) – the app loads the last 30 days | Menna |
| GET | `/api/encounters/{id}` | doctor, nurse | one encounter | Menna |
| PUT | `/api/encounters/{id}/vital-signs` | doctor, nurse | record / correct vital signs | Menna |
| GET | `/api/patients/{id}/encounters` | doctor, nurse | visit history | Menna |
| GET | `/api/medications` | doctor, nurse | medicines + batches + status | Salma |
| GET | `/api/medications/available` | doctor, nurse | prescription box: not expired, quantity > 0 | Salma |
| GET | `/api/medications/alerts` | doctor, nurse | expired / expiring soon / low stock | Salma |
| GET | `/api/medications/movements` | doctor, nurse | stock history | Salma |
| POST | `/api/medications` | nurse | receive stock (new medicine / new batch / more units) | Salma |
| POST | `/api/medications/batches/{id}/adjust` | nurse | `{quantityChange, reason}` (never below 0) | Salma |
| POST | `/api/emergencies` | nurse, patient | report `{type, location, description, phone}` – straight to the doctor (SENT), for everyone | Salma |
| POST | `/api/emergencies/public` | **public** | report from the login page (guest) → SENT, straight to the doctor | Salma |
| PATCH | `/api/emergencies/{id}/decline` | doctor | `{advice}` (free text, ≤ 500) – "not an emergency" + what the patient should do: SENT → DECLINED. Only before he acknowledged it (else 409). The nurse gets 403 – she does not triage (clinical feedback, Dec 2026; V19) | Salma |
| GET | `/api/emergencies/mine` | patient | the patient's own reports with status and the doctor's answer (`nurseAdvice` – column name kept from V6) | Salma |

Every emergency in the answers has `reportedBy` (the reporter's name, "Guest" without an account) and `reporterPatientId`.
| GET | `/api/emergencies`, `/api/emergencies/active` | doctor, nurse | all / active for the doctor (SENT, ACKNOWLEDGED, ON_THE_WAY) | Salma |
| PATCH | `/api/emergencies/{id}/advance` | doctor | Sent → Acknowledged → On the way → Completed (the doctor cannot report, only receive) | Salma |
| POST | `/api/patients/{id}/intake-forms` | doctor, nurse | the 31 answers (all mandatory) → updates the patient record | Marvey |
| GET | `/api/patients/{id}/intake-forms` | doctor, nurse | earlier forms (`submittedByPatient`, `verified`) | Marvey |
| POST | `/api/patients/me/intake-forms` | patient | the patient fills in the form in the app `{language, sex, answers}` – waits for review, the record is **not** changed yet (V17) | Hagar |
| GET | `/api/intake-forms/to-review` | doctor, nurse | forms filled in by patients, not reviewed yet | Hagar |
| PATCH | `/api/intake-forms/{id}/verify` | doctor, nurse | reviewed with the patient → allergies, illnesses, medicines go to the record (409 if already reviewed) | Hagar |
| GET | `/api/statistics/monthly?month=2026-11` | doctor | monthly report, calculated in the database (same report the hotels see) | Marvey |
| GET | `/api/follow-ups?status=` | doctor, nurse | all follow-ups (status incl. calculated `OVERDUE` / `TODAY`) | Ahmed |
| POST | `/api/follow-ups` | doctor, nurse | new follow-up (409 if the slot is taken) | Ahmed |
| PATCH | `/api/follow-ups/{id}/confirm` · `/decline` · `/missed` · `/reschedule` | doctor, nurse | status changes; `reschedule` also moves a MISSED one back to UPCOMING | Ahmed |
| PATCH | `/api/follow-ups/{id}/undo-missed` | doctor, nurse | MISSED → UPCOMING (409 if not missed or already booked again) | Ahmed |
| GET | `/api/patients/{id}/follow-ups` | doctor, nurse | one patient's follow-ups | Ahmed |
| GET | `/api/appointments/free-slots?date=` | any logged-in | free clinic slots inside the working hours, every 30 min – without the slots of **every** patient's active booking and of walk-in visits (a visit not started from a booking blocks the slot it started in), and without past times today. The patient portal always asks this (a patient's browser only knows her/his own bookings); `POST /api/appointments` refuses such a slot with 409 | Ahmed |
| GET | `/api/clinic/settings` | **public** | working hours (1 or 2 periods), the doctor's name + phone (emergency "Call the doctor"), `slots` (V15) | Hagar |
| PUT | `/api/clinic/settings` | doctor | `{doctorName, doctorPhone, morningStart, morningEnd, eveningStart?, eveningEnd?}` – full/half hours, periods must not overlap | Hagar |
| POST | `/api/appointments` | patient | book → status REQUESTED | Ahmed |
| GET | `/api/appointments/mine` | patient | own appointments (each has `rebookedAs`) | Ahmed |
| POST | `/api/appointments/{id}/rebook` | patient | book one of the own MISSED appointments again `{date, time}` → new REQUESTED (404 not own, 409 not missed / already booked again) | Ahmed |

Emergency report body: `{ type*, location*, description, phone, photo }`. **photo** is an image data URL (`data:image/jpeg;base64,...`, at most about 1 MB) and is **optional** for everyone, so a report is never held up (the form asks for it prominently only for Fall / injury, Allergic reaction and Other). The photo is returned in every alert (`photo`).
## Example: save an encounter with a prescription and a follow-up

```http
POST /api/encounters
Authorization: Bearer eyJ…
Content-Type: application/json

{
  "patientId": 1,
  "complaint": "Fever, sore throat",
  "classification": "Respiratory",
  "diagnosis": "Pharyngitis",
  "diagnosisStatus": "PROVISIONAL",
  "vitalSigns": { "temperature": 38.6, "spo2": 97, "pulse": 92 },
  "prescriptions": [ { "medicationId": 1, "quantity": 10, "dose": "500 mg", "frequency": "3x daily", "durationDays": 3 } ],
  "followUp": { "date": "2026-12-03", "time": "10:30", "reason": "Re-check throat" }
}
```

The whole request is **one transaction**: if the stock is not enough (409) or the follow-up time is taken (409), nothing is saved.
