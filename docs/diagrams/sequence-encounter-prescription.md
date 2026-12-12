# Sequence diagram – Encounter with prescription and follow-up (owner: Menna)

```mermaid
sequenceDiagram
    autonumber
    actor D as Doctor
    participant P as Encounter page
    participant EC as EncounterController
    participant ES as EncounterService
    participant MS as MedicationService (Salma)
    participant FS as FollowUpService (Ahmed)
    participant DB as PostgreSQL

    D->>P: select patient
    P-->>D: allergy banner (e.g. Penicillin)
    D->>P: vitals, complaint, examination, classification, diagnosis
    P->>EC: GET /api/medications/available
    EC-->>P: medicines in stock, not expired, with quantity left
    D->>P: add Amoxicillin × 2
    P-->>D: ⚠ allergy warning (penicillin group)
    D->>P: replace with Paracetamol × 10, follow-up 3 Dec 10:30, Save
    P->>EC: POST /api/encounters {…, prescriptions, followUp}
    EC->>ES: create(request, doctorId)
    Note over ES,DB: one transaction – all or nothing
    ES->>DB: INSERT encounter, vital_signs, prescriptions
    loop each prescription
        ES->>MS: dispense(medicationId, 10, doctorId, prescriptionId)
        MS->>DB: earliest-expiring batch: quantity − 10
        MS->>DB: INSERT stock_movement (DISPENSED, −10)
        alt not enough stock
            MS-->>ES: 409 Not enough …
            ES-->>EC: rollback (nothing saved)
            EC-->>P: 409 message
        end
    end
    ES->>FS: createFromEncounter(patient, encounterId, 3 Dec, 10:30, reason)
    FS->>DB: slot free? INSERT follow_up (UPCOMING)
    ES-->>EC: EncounterDto (+ warnings, plannedFollowUpId)
    EC-->>P: 201 Created
    P-->>D: "Encounter saved – stock updated – follow-up planned"
```
