# 3.1 Authentication, Roles, Dashboard, Patient Portal

Owner: Hagar Khaled

## Functional requirements

| ID | Requirement | Priority |
|---|---|---|
| FR-AUTH-1 | The system shall let doctors, nurses and patients log in with username and password on a Doctor / Nurse / Patient tab. | High |
| FR-AUTH-2 | The system shall reject a wrong password and an account used on the wrong tab, with a clear message. | High |
| FR-AUTH-3 | Hotel guests log in with a **permanent room account** (username = room ID, e.g. SR-214). At check-in the nurse links the guest and sets a password (or a temporary 6-digit one is generated). At check-out – or automatically after the check-out date – the account is deactivated and the guest link is reset to NULL. Staff patients get a phone-number account. There is no public sign-up. | High |
| FR-AUTH-6 | A guest's reports and appointments are linked to the patient, not to the room login, so the next guest of the same room never sees them. | High |
| FR-AUTH-4 | Pages and buttons shall be shown or hidden by role; pages of another role shall be blocked by route (a patient opening `/patients` lands on the portal). | High |
| FR-AUTH-5 | The session shall end when the browser is closed. | Medium |
| FR-AUTH-7 | Every user shall be able to change her/his password (current password + new password, min. 4 characters). | High |
| FR-AUTH-8 | "Forgot password?" on the login page sends a reset request without login (same answer whether the account exists or not). The doctor resets any account, the nurse guest/patient accounts: a temporary 6-digit password is shown once and handed over in person; at the next sign-in the user must choose a new password first. | High |
| FR-AUTH-10 | The "Forgot password?" dialog explains the next steps (1. the request is sent, 2. the hotel reception (guests and resort employees) or the doctor (clinic staff) gives a temporary 6-digit password in person or by phone, 3. a new password is chosen at the next sign-in) and has a "Back to sign in" button. The doctor sees waiting staff requests as a badge in the top bar; the hotel sees its requests as a count on the Front desk tab. | High |
| FR-AUTH-9 | The login page follows the design system (sky and beach illustration, "Doctor on call now") and can be shown in English, Arabic (right to left), German, Italian, Russian and Polish. | Medium |
| FR-UI-1 | All pages use the design-system colour tokens (lagoon, sun, palm, orchid, danger); doctor and nurse can switch to the dark "Night shift" theme; printing always uses the light colours. | Medium |
| FR-DASH-1 | The dashboard shall show today's visits, follow-ups today and overdue, medication alerts and active emergencies. | High |
| FR-DASH-2 | All dashboard numbers shall come from the shared stores / API – the same data as the other pages. | High |
| FR-DASH-3 | The nurse's dashboard shall list appointment requests waiting for confirmation. | Medium |
| FR-DASH-4 | The doctor shall see a red banner on every page while an emergency sent to the doctor is not completed; the nurse sees a yellow banner while patient reports wait for her review. | High |
| FR-DASH-5 | The doctor sees waiting password-reset requests of clinic staff on the dashboard (guest requests go to the hotel). | Medium |
| FR-PORTAL-1 | A patient shall be able to book an appointment (only free time slots). | High |
| FR-PORTAL-2 | A patient shall be able to report an emergency (type, location, description, **required photo of the incident**, optional phone). | High |
| FR-PORTAL-5 | Phone-style portal: header with room, hotel and "Hello, <first name>"; two big buttons (Book an appointment, Report an emergency) that open their own screen with a back arrow; "Your appointments" as cards with a date badge and a status pill. Patients always see the Day colours (Night shift is for staff only). | Medium |
| FR-PORTAL-3 | A patient shall see only her/his own upcoming appointments and their status. | High |
| FR-PORTAL-4 | The login page shall have a "Report an emergency" button that works without an account. | High |
| FR-PORTAL-6 | The patient chooses the portal language (EN · ع · DE · IT · RU · PL; Arabic right-to-left). The choice is remembered and also used by the login page. On a laptop the portal shows two columns (greeting and buttons left, appointments right); on a phone one column. | High |
| FR-PORTAL-7 | Guest accounts belong to the hotel (Dec 2026: the clinic's Guest accounts page was removed). The hotel front desk checks guests in and out, changes the departure (copied into the clinic record at once), gives new room passwords and handles "Forgot password" requests. The clinic sees each guest's hotel stays read-only in Patient Records (filters "In the hotel" / "Checked out"). | High |

## Use cases (see `docs/diagrams/use-case.puml`)

**UC-1 Log in.** Actor: doctor / nurse / patient (room number + password). Main flow: choose tab → enter credentials → system checks the
password (BCrypt) and the role → returns a JWT → user lands on the dashboard (staff) or the portal (patient).
Alternative: wrong password or wrong tab → error message, no session.

**UC-2 Report emergency without account.** Actor: guest. Login page → "Report an emergency" → type + location
(mandatory) → sent; the doctor's banner appears.

**UC-3 Check-in / check-out.** Actor: nurse. Patient record → Portal access → choose a free room, check-out date,
password → the guest can log in with the room number. Check out (or the day after the check-out date) → the room
login stops working and is free for the next guest.
