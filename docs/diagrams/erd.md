# Entity-Relationship Diagram (owner: Salma)

Tables are created by the Flyway migrations V1–V11 in `backend/src/main/resources/db/migration`.

```mermaid
erDiagram
    USERS {
        bigint id PK
        varchar full_name
        varchar username UK
        varchar password_hash
        varchar role "DOCTOR | NURSE | PATIENT"
        varchar phone_number
        bigint patient_id FK "PATIENT: the guest checked in, NULL when the room is empty"
        boolean active "room account switched on at check-in"
        date check_out_date "room account stops after this day"
        boolean must_change_password "after a reset by the clinic"
    }
    PASSWORD_RESET_REQUESTS {
        bigint id PK
        bigint user_id FK
        varchar status "PENDING | DONE"
        timestamp requested_at
        bigint resolved_by FK "doctor or nurse"
        timestamp resolved_at
    }
    PATIENTS {
        bigint id PK
        varchar full_name
        date date_of_birth "age is calculated"
        varchar sex
        varchar nationality
        varchar phone
        varchar patient_type "GUEST | STAFF"
        varchar place_of_stay
        varchar room
        varchar allergies
        varchar chronic_diseases
        varchar current_medicines
        varchar language "intake form language"
        date arrival_date
        date departure_date
    }
    INTAKE_FORMS {
        bigint id PK
        bigint patient_id FK
        varchar language
        text answers "JSON"
        date signed_date
        bigint entered_by FK
    }
    CLASSIFICATIONS {
        bigint id PK
        varchar name UK
        boolean active
    }
    ENCOUNTERS {
        bigint id PK
        bigint patient_id FK
        bigint doctor_id FK
        bigint classification_id FK
        bigint follow_up_id FK "nullable: started from a follow-up"
        timestamp visit_datetime
        varchar complaint
        varchar diagnosis
        varchar diagnosis_status
    }
    VITAL_SIGNS {
        bigint id PK
        bigint encounter_id FK, UK
        decimal temperature
        int systolic
        int diastolic
        int pulse
        int respiratory_rate
        int spo2
    }
    MEDICATIONS {
        bigint id PK
        varchar name UK
        varchar type
        int min_quantity
    }
    MEDICATION_BATCHES {
        bigint id PK
        bigint medication_id FK
        varchar batch_number
        int quantity "CHECK >= 0"
        date expiry_date
    }
    PRESCRIPTIONS {
        bigint id PK
        bigint encounter_id FK
        bigint medication_id FK
        int quantity
        varchar dose
        varchar frequency
        int duration_days
    }
    STOCK_MOVEMENTS {
        bigint id PK
        bigint batch_id FK
        varchar type "RECEIVED | DISPENSED | ADJUSTED"
        int quantity
        bigint user_id FK
        bigint prescription_id FK "nullable"
        timestamp created_at
    }
    FOLLOW_UPS {
        bigint id PK
        bigint patient_id FK
        bigint encounter_id FK "nullable: planned in this encounter"
        varchar source "ENCOUNTER | STAFF | PATIENT_BOOKING"
        date appointment_date
        time appointment_time
        varchar status
        varchar booked_slot UK "no double booking"
        bigint rebooked_as FK "missed one booked again by the patient (once)"
    }
    EMERGENCY_ALERTS {
        bigint id PK
        varchar type
        varchar location
        varchar photo "image data URL, required for patient and guest reports"
        bigint reported_by FK "NULL = guest"
        varchar reporter_name "shown to nurse and doctor"
        varchar reporter_role
        bigint reporter_patient_id FK "patient's own reports (GET /mine)"
        varchar status "PENDING_REVIEW | DECLINED | SENT | ACKNOWLEDGED | ON_THE_WAY | COMPLETED"
        varchar nurse_advice "required when declined"
        bigint reviewed_by FK "nurse"
        timestamp reviewed_at
        timestamp created_at
        timestamp acknowledged_at
        timestamp completed_at
    }

    PATIENTS ||--o| USERS : "has account"
    PATIENTS ||--o{ INTAKE_FORMS : fills
    PATIENTS ||--o{ ENCOUNTERS : has
    PATIENTS ||--o{ FOLLOW_UPS : has
    FOLLOW_UPS |o--o| FOLLOW_UPS : "booked again as"
    USERS ||--o{ ENCOUNTERS : "doctor of"
    CLASSIFICATIONS ||--o{ ENCOUNTERS : classifies
    ENCOUNTERS ||--o| VITAL_SIGNS : records
    ENCOUNTERS ||--o{ PRESCRIPTIONS : contains
    MEDICATIONS ||--o{ PRESCRIPTIONS : "prescribed as"
    MEDICATIONS ||--o{ MEDICATION_BATCHES : "stocked in"
    MEDICATION_BATCHES ||--o{ STOCK_MOVEMENTS : changes
    PRESCRIPTIONS ||--o{ STOCK_MOVEMENTS : "dispensed by"
    USERS ||--o{ STOCK_MOVEMENTS : "done by"
    ENCOUNTERS ||--o{ FOLLOW_UPS : plans
    FOLLOW_UPS ||--o| ENCOUNTERS : "completed by"
    USERS ||--o{ EMERGENCY_ALERTS : reports
    USERS ||--o{ EMERGENCY_ALERTS : "reviews (nurse)"
    PATIENTS ||--o{ EMERGENCY_ALERTS : "reported by"
    USERS ||--o{ PASSWORD_RESET_REQUESTS : "asks for"
    USERS ||--o{ PASSWORD_RESET_REQUESTS : "resets (doctor / nurse)"
```

**Design notes**
- `prescriptions.medication_id` (not a batch): with FEFO one prescription can take units from two batches;
  which batch was used is stored in `stock_movements`.
- `follow_ups.booked_slot` is UNIQUE and set to NULL when a request is declined, so a declined request frees the slot.
