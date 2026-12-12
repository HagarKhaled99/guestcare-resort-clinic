package com.resortclinic.backend.encounter;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

/**
 * A medicine prescribed in an encounter (table "prescriptions").
 * Saving it takes the quantity out of stock (MedicationService.dispense, TA comment 7).
 */
@Entity
@Table(name = "prescriptions")
public class Prescription {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "encounter_id")
    private Encounter encounter;

    @Column(name = "medication_id", nullable = false)
    private Long medicationId;

    @Column(nullable = false)
    private int quantity;

    private String dose;
    private String frequency;

    @Column(name = "duration_days")
    private Integer durationDays;

    protected Prescription() {
        // for JPA
    }

    public Prescription(Encounter encounter, Long medicationId, int quantity, String dose, String frequency,
                        Integer durationDays) {
        this.encounter = encounter;
        this.medicationId = medicationId;
        this.quantity = quantity;
        this.dose = dose;
        this.frequency = frequency;
        this.durationDays = durationDays;
    }

    public Long getId() { return id; }
    public Encounter getEncounter() { return encounter; }
    public Long getMedicationId() { return medicationId; }
    public int getQuantity() { return quantity; }
    public String getDose() { return dose; }
    public String getFrequency() { return frequency; }
    public Integer getDurationDays() { return durationDays; }
}
