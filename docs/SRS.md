# Software Requirements Specification – Resort Clinic System

Version 2.0 · Phase 2 · collected by Hagar Khaled (each module section is written by its owner)

## 1. Introduction

**Purpose.** This document lists the functional and non-functional requirements of the Resort Clinic System,
a clinical information system for a general clinic in a resort area (one physician, two nurses) that serves
guests and staff of several hotels.

**Scope.** In scope: patient records, clinical encounters with prescriptions linked to the medication stock,
follow-ups and patient bookings, medication inventory, emergency alerts, a multilingual printable intake form,
and automatic monthly statistics. Out of scope: billing and insurance claims, integration with hospital systems,
automatic reading of handwritten forms.

**Users.** Doctor, Nurse, Patient (limited account), Guest without account (emergency button only).

**Definitions.** *Encounter* = a visit that happened (medical record). *Follow-up / appointment* = a visit planned
for the future, with a status. In the app an encounter is shown as a **Visit** (the code keeps the word *encounter*).
*Room account* = permanent patient login per hotel room, used by the guest who is checked in. *FEFO* = first-expiry-first-out. *Overdue* = date passed and still Upcoming.

## 2. Overall description

- Frontend: React 19 single-page app (Vercel). Backend: Spring Boot 4 REST API, Java 21 (Render).
  Database: PostgreSQL 17 on Neon with Flyway migrations. External: RxNav (medicine names).
- Every request to the backend carries a signed JWT; passwords are stored as BCrypt hashes.
- The signed paper intake form stays part of the workflow (legal reasons); the system digitises the work around it.

## 3. Functional requirements

Each module owner keeps her/his section up to date:

| § | Module | Owner | File |
|---|---|---|---|
| 3.1 | Authentication, roles, dashboard, patient portal | Hagar | [srs/01-auth-dashboard-portal.md](srs/01-auth-dashboard-portal.md) |
| 3.2 | Patient records, clinical encounter and prescriptions | Menna | [srs/02-patients-encounters.md](srs/02-patients-encounters.md) |
| 3.3 | Medication inventory, emergency alerts | Salma | [srs/03-medications-emergency.md](srs/03-medications-emergency.md) |
| 3.4 | Multilingual intake form, statistics and monthly report | Marvey | [srs/04-intake-statistics.md](srs/04-intake-statistics.md) |
| 3.5 | Follow-ups and appointments, CI/CD, deployment | Ahmed | [srs/05-follow-ups-cicd.md](srs/05-follow-ups-cicd.md) |

## 4. Non-functional requirements

| ID | Requirement |
|---|---|
| NFR-1 Security | All endpoints except login, health and the public emergency report require a valid JWT. Role checks on every endpoint (`@PreAuthorize`). Passwords only as BCrypt hashes. Secrets only in environment variables, never in git. |
| NFR-2 Privacy | A patient sees only her/his own appointments and reports; never other patients or medical notes. Demo data only – no real patient data in the repository. |
| NFR-3 Session | The login is kept in sessionStorage: closing the browser logs out (shared clinic computer). Tokens expire after 8 hours. |
| NFR-4 Data integrity | Stock never goes below zero; no double booking of a time slot (database UNIQUE + check in the service); an encounter with its prescriptions and follow-up is saved in one transaction. |
| NFR-5 Usability | Works on desktop and mobile widths; the intake form exists in 6 languages incl. right-to-left Arabic; printed pages show no menus or buttons. |
| NFR-6 Performance | Every page loads in under 2 seconds on the clinic network; the doctor's emergency banner refreshes at least every 5 seconds. |
| NFR-7 Maintainability | One folder per page, one backend package per module, one Flyway file per table change. Every module has automated tests; CI runs them on every pull request. |
| NFR-8 Availability | Deployed on Vercel + Render + Neon; health check `GET /api/health`. |
| NFR-9 One source of data | With `REACT_APP_API_URL` set, the database is the only source: every save goes through the API (new records get the database id) and the pages load fresh data after sign-in and every 10 seconds. If the database cannot be reached, a message is shown and nothing is kept only in the browser (an emergency report tells the reporter to call the clinic). Without it the app runs in demo mode in the browser. |

## 5. Traceability to the TA feedback

| TA comment | Requirement(s) |
|---|---|
| 1 Patient access for booking + emergencies | FR-AUTH-3, FR-AUTH-6, FR-PORTAL-1…4, FR-FU-6, FR-EM-2 |
| 2 Mandatory answers, professional print | FR-INT-2, FR-INT-3, FR-INT-4 |
| 3 Age from date of birth | FR-PAT-2 |
| 4 No hotel name on the form | FR-INT-5 |
| 5 Follow-ups vs encounters | FR-FU-1…5, FR-ENC-7 |
| 6 Type and batch check boxes | FR-MED-2 |
| 7 Prescribing decreases stock | FR-ENC-4, FR-MED-4 |
| 8 Charts disappear when printing | FR-STAT-4 |
| 9 Link everything that must be linked | FR-ENC-4…7, FR-DASH-2, FR-INT-6, FR-INT-8, FR-PAT-6 |
| Phase 2 additions (team) | Patient emergencies straight to the doctor, call first FR-EM-6, FR-EM-7 · photo of the incident FR-EM-8 · phone-style portal FR-PORTAL-5 · portal languages FR-PORTAL-6 · guest accounts page FR-PORTAL-7 · forgot-password steps FR-AUTH-10 · missed appointments undo / reschedule / book again FR-FU-7, FR-FU-8 · collapsible encounter sections FR-ENC-9 · clean printing FR-PRINT-1 · password change / reset FR-AUTH-7, FR-AUTH-8 · new login and languages FR-AUTH-9 · design-system theme FR-UI-1 |
