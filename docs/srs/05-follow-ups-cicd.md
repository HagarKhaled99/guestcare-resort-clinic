# 3.5 Follow-Ups and Appointments, CI/CD, Deployment

Owner: Ahmed

## Definitions (answer to TA comment 5)

- **Encounter** = a visit that has happened (a medical record).
- **Follow-up / appointment** = a visit planned for the future (a schedule entry with a status).
  It is created from an encounter (doctor), by staff, or by a patient booking (confirmed by the nurse).

## Functional requirements

| ID | Requirement | Priority |
|---|---|---|
| FR-FU-1 | All follow-ups live in one shared list (followUpStore / table `follow_ups`); the Encounter and Follow-Ups pages never keep separate copies. | High |
| FR-FU-2 | Statuses: Requested, Upcoming, Completed, Missed, Declined. "Today" and "Overdue" (date passed, still Upcoming) are calculated, not stored. | High |
| FR-FU-3 | No double booking: one patient per date + time; a taken slot is refused with a message. | High |
| FR-FU-4 | Tabs: All, Today, Upcoming, Overdue, Requested, Completed, Missed. Actions: Start visit, Mark missed, Reschedule; Confirm / Decline for requests. | High |
| FR-FU-5 | "Start visit" opens a new encounter for the patient, linked to the follow-up; saving it marks the follow-up Completed. | High |
| FR-FU-6 | Patients book in the portal: tap one of the next 7 days, tap a free time (09:00–16:30, every 30 min; taken and past times are crossed out), write the reason → status Requested. A declined request frees the slot. | High |
| FR-FU-7 | A missed appointment can still be changed by the nurse or doctor: "Undo missed" (back to Upcoming) or "Reschedule" (new date and time, status Upcoming); the change is saved in the database. | High |
| FR-FU-8 | The patient sees missed appointments of the last 30 days in the portal with "Book again": same reason, a new free time → a new Requested booking. A missed appointment can be booked again only once (`rebooked_as`). | High |
| FR-CI-1 | Every pull request runs frontend tests + build and backend `mvn test` once; a red check blocks the merge. | High |
| FR-CI-2 | After a merge into `main` and green CI, the frontend is deployed to Vercel and the backend to Render. | Medium |

## Main scenario – booking (see `docs/diagrams/sequence-booking.md`)

Patient opens the portal → Book appointment → chooses 4 Dec, sees only free times → 10:00, "Sunburn" →
request (Requested) → nurse sees it on the dashboard → Confirm → Upcoming; the patient's list shows "Upcoming".
