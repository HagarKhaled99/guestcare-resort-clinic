# Sequence diagram – Patient booking (owner: Ahmed)

```mermaid
sequenceDiagram
    autonumber
    actor P as Patient
    participant Portal as Patient portal + BookAppointmentForm
    participant FC as FollowUpController
    participant FS as FollowUpService
    participant DB as PostgreSQL
    actor N as Nurse
    participant FU as Follow-Ups page

    P->>Portal: Book appointment, choose 4 Dec
    Portal->>FC: GET /api/appointments/free-slots?date=2026-12-04
    FC->>FS: freeSlots(date)
    FS->>DB: SELECT booked_slot FROM follow_ups WHERE date = ?
    FS-->>Portal: ["09:00", "09:30", …] (taken slots removed)
    P->>Portal: 10:00, reason "Sunburn"
    Portal->>FC: POST /api/appointments {date, time, reason}
    FC->>FS: book(patientId from JWT, …)
    alt slot still free
        FS->>DB: INSERT follow_up (REQUESTED, PATIENT_BOOKING, booked_slot UNIQUE)
        FC-->>Portal: 201 Requested
        Portal-->>P: "Waiting for the nurse to confirm"
    else taken meanwhile
        FC-->>Portal: 409 "already booked"
    end
    N->>FU: Requested tab (also on the nurse dashboard)
    N->>FC: PATCH /api/follow-ups/{id}/confirm
    FC->>FS: confirm(id)
    FS->>DB: status = UPCOMING
    Note over P,Portal: "My appointments" now shows Upcoming
```
