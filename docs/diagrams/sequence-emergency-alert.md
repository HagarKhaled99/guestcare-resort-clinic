# Sequence diagram – Emergency alert, straight to the doctor (owner: Salma)

The doctor only **receives** emergencies – and he alone decides on them. Every report (nurse, patient or guest)
goes straight to him. Clinical feedback (Dec 2026): the nurse does not approve or decline reports.
A patient or guest is asked to **call the doctor first**; the written report is the second, optional step.

```mermaid
sequenceDiagram
    autonumber
    actor P as Patient / guest
    participant F as EmergencyReportForm
    participant API as EmergencyController
    participant DB as PostgreSQL
    actor D as Doctor

    P->>D: 1. "Call the doctor first" (tel: link with the doctor's phone)
    opt 2. no answer, or to give the details in writing (optional, recommended)
        P->>F: type + location (mandatory), description, phone, photo (optional)
        F->>API: POST /api/emergencies (patient) or /public (guest)
        API->>DB: INSERT emergency_alert (status SENT, reporter_patient_id)
        API-->>F: 201 Created
        F-->>P: "Your report was sent to the doctor"
    end
    loop every 5 seconds + on change
        D->>API: GET /api/emergencies/active
    end
    API-->>D: red banner on every page

    alt an emergency
        D->>API: PATCH …/advance (ACKNOWLEDGED → ON_THE_WAY → COMPLETED)
        API->>DB: status + time of every step
    else not an emergency (only before he acknowledged it)
        D->>API: PATCH /api/emergencies/{id}/decline {advice}
        API->>DB: status = DECLINED, nurse_advice (= the doctor's answer), reviewed_by, reviewed_at
        P->>API: GET /api/emergencies/mine
        API-->>P: "What to do – from Dr. …" + the advice
    end

    Note over API,D: A nurse's own report: POST /api/emergencies → status SENT → the same way to the doctor
```
