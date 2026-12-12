# Activity diagram – Intake workflow (owner: Marvey)

```mermaid
flowchart TD
    A([Patient arrives at the clinic]) --> B[Nurse selects the patient's language]
    B --> C[Print blank form: header, form number, 31 yes/no questions, signature line]
    C --> D[Patient ticks Yes or No for every question and signs]
    D --> E{Existing patient?}
    E -- No --> F[Nurse registers the patient: date of birth, place of stay, phone]
    E -- Yes --> G[Open the patient record]
    F --> H[Intake form: Enter answers, choose the patient]
    G --> H
    H --> I[Nurse enters the ticked answers]
    I --> J{All questions answered and<br/>'specify' filled where Yes?}
    J -- No --> K[Missing questions are highlighted] --> I
    J -- Yes --> L[Safety warnings: allergy, blood thinners, pregnancy<br/>+ suggested classification]
    L --> M[Save: allergies, chronic diseases, current medicines<br/>written into the patient record]
    M --> N[Doctor opens the encounter: allergy banner + warnings when prescribing]
    N --> O([End])
```
