# Clinical feedback (December 2026) – analysis, plan and what was changed

This document answers the feedback session point by point: what the system already did, what was missing, what was changed, and what is still open.
The numbering follows the feedback document (there is no point 5).

## 1. Status before the change

| # | Requirement | Before | Now |
|---|---|---|---|
| 1 | Hotel front desk role | Partly: one `HOTEL` account for all three hotels; check-in/out, departure, employees | Done: one reception account per hotel, own-hotel scope, occupied/vacant list, new room password, English/Arabic |
| 2 | Nurse permissions | Partly: only the doctor saves visits; **conflict**: the nurse wrote free-text "advice" when declining a patient's emergency | Done: fixed organisational answers only (frontend + backend); diagnosis and treatment hidden from the nurse in the visit form |
| 3 | "Other" in clinical choices | Partly: examination and diagnosis had it; investigations had it without a text box; management had none | Done: every dropdown has "Other (specify)" with a text box |
| 4 | Emergency communication | Missing: no doctor phone, no call button | Done: "Call the doctor first" with the phone, report form always visible below, "called – no answer" is passed on to the nurse/doctor |
| 6 | Clinic working hours | Missing: fixed 09:00–16:30 in code (frontend and backend) | Done: one or two periods, set by the doctor, shown to patients, used for bookings; emergencies always open |
| 7 | Registration and records | Partly: "Sex" label, types Guest/Staff only, "Place of stay" | Done: the label "Sex" is now "Gender" everywhere (same field), type Non-guest, "Stay place name", no room for non-guests |
| 8 | Intake form by the patient | Missing: staff entered or scanned the paper form | Done: patient fills it in the portal in their language; staff review it before it reaches the record; paper form still signed |
| 9 | Sila reliability | Partly: typed input, "Edit text" + translate again, back-translation, number check | Improved: negation check, medicine-name glossary check, stricter prompt, unclear speech is not translated automatically |

## 2. Conflicts found with existing workflows

- **Nurse advice on emergencies** (point 2): the nurse could decline a report and type what the patient should do. That is a medical instruction. It now uses three fixed answers ("come during opening hours", "book in the app", "the clinic will call you") plus an optional practical note. The backend refuses free text, so the rule cannot be bypassed through the API.
- **Fixed slot times** (point 6): the booking rule 09:00–16:30 lived in two places (React and Java). Both now read the same `clinic_settings` row.
- **Patient-entered data** (point 8): copying patient answers straight into the record (allergies!) would be unsafe. The answers wait until a nurse or doctor reviews them.

## 3. Changes by layer

**Database (Flyway, all additive – no data is deleted)**

| Migration | Change |
|---|---|
| V14 `hotel_receptions` | `users.hotel_code`; demo receptions `sunrise`, `coralbay`, `desertrose` (password 1234) |
| V15 `clinic_settings` | one-row table: doctor name + phone, morning and evening period |
| V16 `patient_gender_and_type` | `patient_type` allows `NON_GUEST` (it also added a separate `gender` column) |
| V18 `one_gender_field` | removes that separate column again: the clinic only wanted the label "Sex" renamed to "Gender" |
| V17 `patient_completed_intake` | `intake_forms.submitted_by_patient`, `verified_by`, `verified_at` |

`spring.flyway.out-of-order=true` is already set, so these apply on Neon even though V900/V901 (demo data) exist there.

**API** (details in [API.md](API.md)): `POST /api/hotel/rooms/{id}/password`; hotel scope on all `/api/hotel/rooms…`; `GET/PUT /api/clinic/settings`; `POST /api/patients/me/intake-forms`, `GET /api/intake-forms/to-review`, `PATCH /api/intake-forms/{id}/verify`; stricter `PATCH /api/emergencies/{id}/decline`; translation answers may carry new warnings.

**Frontend**: hotel page (scope, filter, new password, language); emergency form (call box); nurse review card; visit form (nurse view, "Other" boxes); Follow-ups page (doctor's "Clinic hours"); booking form (hours line); patient form (gender, type, stay place); portal (health form); intake page (review list); Sila (unclear speech).

## 4. Roles after the change

| Action | Doctor | Nurse | Patient | Hotel reception |
|---|---|---|---|---|
| Diagnosis, treatment, prescriptions, medical advice | ✔ | – (prepares the form, vital signs) | – | – |
| Decide on an emergency report (acknowledge, or "not an emergency" + advice) | ✔ | – (sees the reports only) | reports it | – |
| Set clinic hours and doctor's phone | ✔ | – | sees them | – |
| Review a patient-filled intake form | ✔ | ✔ | fills it in | – |
| Check in / out, room passwords | – | – | – | own hotel only |
| See medical records | ✔ | ✔ | own only | **never** |

## 5. Dependencies

No new libraries or paid services. Calling uses a normal `tel:` link (works on phones). Sila keeps the existing Gemini / Azure Translator setup.

On medical terminologies: **RxNorm** (medicine names) and **UMLS** are free with a licence agreement but mostly English. **SNOMED CT** is free only in member countries (Egypt was not a member when we checked – confirm before relying on it) and has few translations into our six languages. **ICD-10/11** has official translations into several languages, but it holds diagnoses, not everyday symptoms. So instead of building on these, Sila uses a small hand-checked glossary of medicine names (`MeaningCheck.java`) and tells the AI to use standard medical words. A larger glossary per language would be the next step if the clinic validates it.

## 6. Prioritised plan (and where we are)

1. **Safety and security first**: nurse permissions, hotel scope, review of patient-entered data. **Done.**
2. **Patient safety in emergencies**: call the doctor. **Done.**
3. **Daily workflow**: clinic hours, registration fields, "Other" boxes. **Done.**
4. **Patient self-service**: intake form in the portal. **Done.**
5. **Sila accuracy**: checks and prompt. **Done**; the evaluation is still open (below).

### Follow-up (Dec 2026): emergencies go straight to the doctor

The doctor asked that the nurse does not decide whether a report is critical. Changed:
- every report (nurse, patient, guest) goes straight to the doctor (status SENT); the nurse's approve / decline and her review list are removed (`/pending-review` and `/approve` no longer exist; `/decline` is doctor only, with free-text advice);
- Flyway **V19** moves reports still waiting for the nurse to SENT; demo **V903** does the same for the demo data;
- the patient / guest screen: **1. Call the doctor first**, then **2. "No answer? Send a written report"** – optional but recommended; the photo stays optional.
This replaces the "fixed nurse answers" of point 2 above.

## 7. Still open

- **Sila evaluation across languages**: needs a test set of real clinic sentences (symptoms, negations, doses) translated by native speakers. The plan: 30 sentences × 6 languages, scored for meaning errors, run before and after each change.
- **Hotel page languages**: English and Arabic now. More languages can be added in `hotelText.js`.
- **Name fields**: kept as one "Full name (as in the passport)" field. Splitting first and last name would touch every page and the hotel interface. We suggest deciding this with the clinic first.
- **Text of the booking hours line** is English in all portal languages.

## 8. Tests

Frontend 255 tests, backend 145 tests, all passing; production build compiles. New tests cover: hotel scope and new password, fixed nurse answers (UI + API), nurse view of the visit form, "Other" boxes, clinic hours (rules, public read, doctor-only change), call box, non-guest registration, patient intake + review, negation and medicine checks, unclear speech.
