# Class diagram – backend domain model (owner: Menna)

```mermaid
classDiagram
    direction LR

    class User {
        Long id
        String fullName
        String username
        String passwordHash
        Role role
        Long patientId
    }
    class Role {
        <<enumeration>>
        DOCTOR
        NURSE
        PATIENT
    }
    class Patient {
        Long id
        String fullName
        LocalDate dateOfBirth
        Sex sex
        String nationality
        String phone
        Type patientType
        String placeOfStay
        String room
        String allergies
        String chronicDiseases
        String currentMedicines
        +ageOn(LocalDate) int
    }
    class Encounter {
        Long id
        Long patientId
        Long doctorId
        Long followUpId
        LocalDateTime visitDateTime
        String complaint
        String examination
        String diagnosis
        DiagnosisStatus diagnosisStatus
        String treatment
    }
    class Classification {
        Long id
        String name
        boolean active
    }
    class VitalSigns {
        BigDecimal temperature
        Integer systolic
        Integer diastolic
        Integer pulse
        Integer respiratoryRate
        Integer spo2
        +warnings() List~String~
    }
    class Prescription {
        Long id
        Long medicationId
        int quantity
        String dose
        String frequency
        Integer durationDays
    }
    class Medication {
        Long id
        String name
        MedicationType type
        int minQuantity
        +totalQuantity() int
        +batchesByExpiry() List
    }
    class MedicationBatch {
        Long id
        String batchNumber
        int quantity
        LocalDate expiryDate
        +change(int delta)
    }
    class StockMovement {
        Type type
        int quantity
        Long userId
        Long prescriptionId
    }
    class FollowUp {
        Long id
        Long patientId
        Long encounterId
        Source source
        LocalDate date
        LocalTime time
        Status status
        +displayStatus(LocalDate) String
        +confirm()
        +complete(Long)
    }
    class EmergencyAlert {
        String type
        String location
        ReporterRole reporterRole
        Status status
        +advance(Long userId)
    }
    class IntakeForm {
        Long patientId
        String language
        String answers
        LocalDate signedDate
    }

    class EncounterService {
        +create(CreateRequest, doctorId) EncounterDto
    }
    class MedicationService {
        +dispense(medId, qty, userId, prescriptionId, today) List
        +receive(ReceiveRequest, userId)
    }
    class FollowUpService {
        +createFromEncounter(...) FollowUp
        +completeWithEncounter(id, encounterId)
        +book(...) FollowUp
    }

    User --> Role
    User "0..1" --> "1" Patient : patient account
    Patient "1" --> "*" Encounter
    Patient "1" --> "*" FollowUp
    Patient "1" --> "*" IntakeForm
    Encounter "*" --> "1" Classification
    Encounter "1" *-- "0..1" VitalSigns
    Encounter "1" *-- "*" Prescription
    Prescription "*" --> "1" Medication
    Medication "1" *-- "*" MedicationBatch
    MedicationBatch "1" --> "*" StockMovement
    Prescription "1" --> "*" StockMovement : dispensed as
    FollowUp "0..1" --> "0..1" Encounter : planned by / completed by
    EmergencyAlert "*" --> "0..1" User : reported by

    EncounterService ..> MedicationService : dispense()
    EncounterService ..> FollowUpService : createFromEncounter() / completeWithEncounter()
```
