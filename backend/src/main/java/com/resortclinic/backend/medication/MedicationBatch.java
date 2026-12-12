package com.resortclinic.backend.medication;

import java.time.LocalDate;

import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

/** One delivered batch of a medicine, with its own quantity and expiry date (table "medication_batches"). */
@Entity
@Table(name = "medication_batches")
public class MedicationBatch {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "medication_id")
    private Medication medication;

    @Column(name = "batch_number", nullable = false)
    private String batchNumber;

    @Column(nullable = false)
    private int quantity;

    @Column(name = "expiry_date", nullable = false)
    private LocalDate expiryDate;

    protected MedicationBatch() {
        // for JPA
    }

    public MedicationBatch(Medication medication, String batchNumber, int quantity, LocalDate expiryDate) {
        this.medication = medication;
        this.batchNumber = batchNumber;
        this.quantity = quantity;
        this.expiryDate = expiryDate;
    }

    public boolean isExpired(LocalDate today) {
        return expiryDate.isBefore(today);
    }

    /** Adds (positive) or removes (negative) units. Stock can never go below zero. */
    public void change(int delta) {
        if (quantity + delta < 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Batch " + batchNumber + " has only " + quantity + " units.");
        }
        quantity += delta;
    }

    public Long getId() { return id; }
    public Medication getMedication() { return medication; }
    public String getBatchNumber() { return batchNumber; }
    public int getQuantity() { return quantity; }
    public LocalDate getExpiryDate() { return expiryDate; }
}
