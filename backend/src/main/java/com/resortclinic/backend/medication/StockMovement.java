package com.resortclinic.backend.medication;

import java.time.LocalDateTime;

import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

/** History of every stock change (table "stock_movements"). Positive quantity = in, negative = out. */
@Entity
@Table(name = "stock_movements")
public class StockMovement {

    public enum Type { RECEIVED, DISPENSED, ADJUSTED }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "batch_id")
    private MedicationBatch batch;

    @Enumerated(EnumType.STRING)
    @JdbcTypeCode(SqlTypes.VARCHAR)
    @Column(nullable = false)
    private Type type;

    @Column(nullable = false)
    private int quantity;

    @Column(name = "user_id")
    private Long userId;

    @Column(name = "prescription_id")
    private Long prescriptionId;

    private String note;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt = LocalDateTime.now();

    protected StockMovement() {
        // for JPA
    }

    public StockMovement(MedicationBatch batch, Type type, int quantity, Long userId, Long prescriptionId, String note) {
        this.batch = batch;
        this.type = type;
        this.quantity = quantity;
        this.userId = userId;
        this.prescriptionId = prescriptionId;
        this.note = note;
    }

    public Long getId() { return id; }
    public MedicationBatch getBatch() { return batch; }
    public Type getType() { return type; }
    public int getQuantity() { return quantity; }
    public Long getUserId() { return userId; }
    public Long getPrescriptionId() { return prescriptionId; }
    public String getNote() { return note; }
    public LocalDateTime getCreatedAt() { return createdAt; }
}
