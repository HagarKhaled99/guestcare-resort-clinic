# 3.2 Patient Records, Clinical Encounter and Prescriptions

Owner: Menna

## Functional requirements

| ID | Requirement | Priority |
|---|---|---|
| FR-PAT-1 | Doctor and nurse shall register and edit patients: name, date of birth, sex, nationality (dropdown), phone with country code, address, guest/staff, place of stay and room, allergies, chronic diseases. | High |
| FR-PAT-2 | The age shall never be typed or stored; it is calculated from the date of birth everywhere (one helper `ageFromDob`). | High |
| FR-PAT-3 | The date of birth cannot be in the future; the phone number must match the country code format. | High |
| FR-PAT-4 | Patients shall be searchable by name, room or nationality. | High |
| FR-PAT-5 | The patient profile shall show details, an allergy banner, the visit history (all encounters with diagnosis and prescriptions) and the follow-ups. | High |
| FR-PAT-6 | After a new patient is saved, the page offers the next step: **Print intake form** (filled in with the new patient's details) or **Fill in intake form** on screen. Every patient record has an "Intake form" button. | High |
| FR-ENC-1 | The doctor shall record an encounter: vital signs (with warnings for fever, low SpO₂, abnormal BP or pulse), complaint, history, examination, classification, diagnosis (provisional / confirmed). | High |
| FR-ENC-2 | An encounter cannot be saved without patient, complaint, classification and diagnosis. Only the doctor can save. | High |
| FR-ENC-3 | The prescription box shall list only medicines in stock and not expired, with the quantity left. | High |
| FR-ENC-4 | Saving the encounter shall take each prescribed quantity out of stock (earliest-expiring batch first) and record a stock movement. | High |
| FR-ENC-5 | A prescription larger than the stock shall be blocked. | High |
| FR-ENC-6 | The doctor shall be warned when prescribing a medicine the patient is allergic to (incl. groups, e.g. penicillin → amoxicillin). | High |
| FR-ENC-7 | "Follow-up: Yes" shall create one entry in the shared follow-up list, linked to the encounter. An encounter opened with "Start visit" completes its follow-up. | High |
| FR-ENC-8 | The encounter, its prescriptions, stock changes and follow-up are saved in one transaction (all or nothing). | High |
| FR-ENC-9 | Each encounter section can be closed and opened with an arrow next to its title ("Open all" / "Close all"); a section with an error opens again when saving fails. The prescription row never overflows (medicine and quantity on one line, dose, frequency and days on the next, the Add button below). | Medium |

## Main scenario – encounter with prescription (see `docs/diagrams/sequence-encounter-prescription.md`)

1. Doctor selects the patient → allergy banner is shown.
2. Doctor enters vital signs, complaint, examination, classification and diagnosis.
3. Doctor adds Paracetamol × 10 → the list shows "200 left"; no allergy warning.
4. Doctor ticks Follow-up: Yes, 3 Dec 10:30.
5. Save → stock 200 → 190 (batch PAR-001 first), movement DISPENSED −10, follow-up "Upcoming" in the shared list.
