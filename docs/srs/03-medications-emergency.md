# 3.3 Medication Inventory and Emergency Alerts

Owner: Salma

## Functional requirements

| ID | Requirement | Priority |
|---|---|---|
| FR-MED-1 | The nurse shall add stock: medicine name (with RxNav suggestions), quantity, expiry month, minimum stock. The doctor can view the inventory. | High |
| FR-MED-2 | The type shall be chosen with check boxes (Tablet, Capsule, Syrup, Injection, Cream/Ointment, Inhaler, Drops – exactly one); the batch with check boxes of the existing batches of that medicine plus "New batch" (shows the batch-number field). | High |
| FR-MED-3 | Each batch shall have a status: Valid, Expiring Soon (within 6 months), Expired, Low Stock (total below the minimum). | High |
| FR-MED-4 | Dispensing (from prescriptions) shall take the earliest-expiring, non-expired batch first; stock never goes below zero. | High |
| FR-MED-5 | Every stock change shall be recorded as a stock movement (received / dispensed / adjusted) with date and user. | High |
| FR-MED-6 | Medicines can be filtered by status and searched by name, type or batch. | Medium |
| FR-MED-7 | The Medications page, the Dashboard and the Encounter page shall use the same inventory. | High |
| FR-EM-1 | Nurse and patient shall report an emergency (the doctor only receives them): type and location mandatory, description and phone optional. | High |
| FR-EM-2 | A guest without account shall report from the login page; patient/guest reports are marked "reported by patient". | High |
| FR-EM-6 | **Straight to the doctor (clinical feedback, Dec 2026):** every report – nurse, patient or guest – goes straight to the doctor (status *Sent*). The nurse does **not** approve or decline reports. Only the doctor decides: he acknowledges it (→ On the way → Completed) or, before acknowledging, answers "not an emergency" with **mandatory advice** for the patient (status *Declined*). For patients and guests the screen shows **"Call the doctor first"** (step 1, call button with the doctor's phone); the written report is **step 2 – optional but recommended** ("No answer? Send a written report"). | High |
| FR-EM-8 | **Photo of the incident:** a patient or guest may add a photo (taken with the phone camera or uploaded; JPEG/PNG/WebP/GIF, made smaller to at most 1024 px). It is **optional** – a report is never held up by it. The doctor (and the nurse) see the photo with the report (click to enlarge). Staff reports have no photo. | High |
| FR-EM-7 | The patient sees each of her/his reports with its status; for a declined report the doctor's answer is shown ("What to do – from Dr. …"). | High |
| FR-EM-3 | Status flow for the doctor: Sent → Acknowledged → On the way → Completed; only the doctor moves it forward; each change stores time and user. The doctor receives every report at once. | High |
| FR-EM-4 | Active emergencies appear on the doctor's dashboard and as a banner on every page. With more than one, **each emergency has its own line, one under the other**, with what happened (type + description), the location, the time and the status. | High |
| FR-EM-9 | **Alarm for the doctor:** a new emergency plays a siren (Web Audio, no sound file), vibrates the phone and – when the page is in the background – shows a system notification; it rings again every 20 s until the doctor acknowledges it. Browsers allow sound only after one tap on the page, so the doctor's top bar has "Turn on alarm" / "Alarm on" (off is remembered on the device). The alarm works while the site is open in a tab or installed on the phone's home screen; a closed browser would need Web Push (future work). | High |
| FR-EM-5 | Reports cannot be deleted, only completed. A patient sees only her/his own reports. | High |

## Main scenario – emergency (see `docs/diagrams/sequence-emergency-alert.md`)

Nurse at the pool reports "Near drowning – Main pool" → the doctor's banner appears within 5 seconds on any page →
doctor clicks Acknowledged → On the way → Completed; the times of every step are shown under the report.

**Patient report (straight to the doctor):** a guest in room SR-214 first presses **"Call Dr. …"**. No answer → she ticks
"I called – the doctor did not answer" and sends the written report (optional, recommended) "Breathing difficulty" →
status *Sent*, the doctor's red banner appears at once. The doctor either
- **acknowledges** it → On the way → Completed (as above), or
- answers **"not an emergency"** with advice, e.g. "Cool shower, after-sun cream, come to the clinic at 18:00" →
  status *Declined*; the patient's portal shows his answer under the report.
The nurse sees all reports but cannot approve, decline or move them.
