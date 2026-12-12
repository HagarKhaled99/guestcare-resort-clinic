# Sequence diagram – Monthly report (owner: Marvey)

```mermaid
sequenceDiagram
    autonumber
    actor D as Doctor
    participant P as Statistics page
    participant U as statisticsUtils
    participant SC as StatisticsController
    participant DB as PostgreSQL

    D->>P: open Monthly Statistics, choose "2026-11"
    alt now: data from the shared stores
        P->>U: buildMonthlyStats("2026-11", encounters, patients, followUps, emergencies)
        U-->>P: totals, groups with percentages, top medicines
    else when the page is switched to the API (same numbers, same rules)
        P->>SC: GET /api/statistics/monthly?month=2026-11
        SC->>DB: COUNT encounters in the month
        SC->>DB: GROUP BY classification / nationality / place_of_stay / patient_type
        SC->>DB: follow_ups COMPLETED vs MISSED, emergency_alerts, SUM(prescriptions) per medicine
        SC-->>P: MonthlyReport (percent = group ÷ total × 100, 1 decimal)
    end
    P-->>D: cards, SVG bar chart, SVG donut chart, tables
    D->>P: Print report
    P-->>D: "November 2026 Clinic Report" – charts printed (SVG + print-color-adjust: exact), no menus
```
