package com.resortclinic.backend.medication;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.OneToMany;
import jakarta.persistence.Table;

/** A medicine in the clinic inventory (table "medications", Flyway V5). Stock is in its batches. */
@Entity
@Table(name = "medications")
public class Medication {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true)
    private String name;

    @Enumerated(EnumType.STRING)
    @JdbcTypeCode(SqlTypes.VARCHAR)
    @Column(nullable = false)
    private MedicationType type;

    @Column(name = "min_quantity", nullable = false)
    private int minQuantity;

    @OneToMany(mappedBy = "medication", cascade = CascadeType.ALL)
    private List<MedicationBatch> batches = new ArrayList<>();

    protected Medication() {
        // for JPA
    }

    public Medication(String name, MedicationType type, int minQuantity) {
        this.name = name;
        this.type = type;
        this.minQuantity = minQuantity;
    }

    public int totalQuantity() {
        return batches.stream().mapToInt(MedicationBatch::getQuantity).sum();
    }

    /** Batches sorted by expiry date: the first one is dispensed first (FEFO). */
    public List<MedicationBatch> batchesByExpiry() {
        return batches.stream().sorted(Comparator.comparing(MedicationBatch::getExpiryDate)).toList();
    }

    public void addBatch(MedicationBatch batch) {
        batches.add(batch);
    }

    public void setMinQuantity(int minQuantity) { this.minQuantity = minQuantity; }

    public Long getId() { return id; }
    public String getName() { return name; }
    public MedicationType getType() { return type; }
    public int getMinQuantity() { return minQuantity; }
    public List<MedicationBatch> getBatches() { return batches; }
}
