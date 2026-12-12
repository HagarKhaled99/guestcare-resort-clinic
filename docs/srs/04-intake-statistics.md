# 3.4 Multilingual Intake Form, Statistics and Monthly Report

Owner: Marvey

## Functional requirements

| ID | Requirement | Priority |
|---|---|---|
| FR-INT-1 | The intake form shall be available in English, Arabic (right-to-left), German, Italian, Russian and Polish, with 31 yes/no questions. | High |
| FR-INT-2 | Every yes/no question is mandatory; "If yes, please specify" is required when Yes is chosen. Women-only questions are required only for women. | High |
| FR-INT-3 | "Print blank form" shall print a professional paper form: clinic header, form number, sections, tick boxes, signature and date lines, page numbers, no menus or buttons. | High |
| FR-INT-4 | "Enter answers" mode: the nurse chooses the patient and enters the ticked answers; the form cannot be saved until it is complete. | High |
| FR-INT-5 | The form has no hotel name (one clinic, many hotels); the place of stay is kept in the patient record. | High |
| FR-INT-6 | Saved answers update the patient record: allergies, chronic diseases, current medicines. | High |
| FR-INT-7 | Allergy, blood-thinner and pregnancy answers show a safety warning; symptoms suggest a case classification. | Medium |
| FR-INT-8 | The form can be opened for one patient (`/patient-intake?patient=ID&mode=print` or `mode=entry`): the printed form is filled in with the patient's details from the record (name, date of birth, nationality, place of stay, phone, stay dates) in the patient's language; the nurse can switch to "fill in on screen" at any time. | High |
| FR-STAT-1 | The doctor shall choose a month and see: total cases, cases and percentages by classification, nationality, place of stay/room, guest vs staff; follow-ups completed vs missed; emergencies; top prescribed medicines. | High |
| FR-STAT-2 | All numbers are calculated from the saved data; percentage = cases in a group ÷ total × 100, rounded to one decimal. | High |
| FR-STAT-3 | The page shows a bar chart and a donut chart. | High |
| FR-STAT-4 | "Print report" prints the report with all charts visible and the title "‹Month Year› Clinic Report" (charts are SVG). | High |
| FR-PRINT-1 | Printed intake form and statistics report: white page, nothing cut off, cards do not split badly; the form number and the page number ("Page X of Y") are printed in the page margin, never over a question. | High |

## Activity – intake workflow (see `docs/diagrams/activity-intake-workflow.md`)

Nurse selects the language → prints the blank form → patient ticks every answer and signs → nurse opens
"Enter answers", selects the patient, enters the ticks → system checks completeness → saves into the record →
the doctor sees allergies in the encounter.
