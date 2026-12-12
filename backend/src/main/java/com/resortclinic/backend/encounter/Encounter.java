package com.resortclinic.backend.encounter;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import jakarta.persistence.CascadeType;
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
import jakarta.persistence.OneToMany;
import jakarta.persistence.OneToOne;
import jakarta.persistence.Table;

/** One visit that has happened – a medical record (table "encounters", Flyway V8). */
@Entity
@Table(name = "encounters")
public class Encounter {

    public enum DiagnosisStatus { PROVISIONAL, CONFIRMED }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "patient_id", nullable = false)
    private Long patientId;

    @Column(name = "doctor_id", nullable = false)
    private Long doctorId;

    @ManyToOne(fetch = FetchType.EAGER, optional = false)
    @JoinColumn(name = "classification_id")
    private Classification classification;

    /** Set when this visit was started from a follow-up ("Start visit"). */
    @Column(name = "follow_up_id")
    private Long followUpId;

    @Column(name = "visit_datetime", nullable = false)
    private LocalDateTime visitDateTime = LocalDateTime.now();

    @Column(nullable = false)
    private String complaint;

    private String history;
    private String examination;

    @Column(nullable = false)
    private String diagnosis;

    @Enumerated(EnumType.STRING)
    @JdbcTypeCode(SqlTypes.VARCHAR)
    @Column(name = "diagnosis_status", nullable = false)
    private DiagnosisStatus diagnosisStatus = DiagnosisStatus.PROVISIONAL;

    private String treatment;
    private String instructions;
    private String notes;

    @OneToOne(mappedBy = "encounter", cascade = CascadeType.ALL)
    private VitalSigns vitalSigns;

    @OneToMany(mappedBy = "encounter", cascade = CascadeType.ALL)
    private List<Prescription> prescriptions = new ArrayList<>();

    protected Encounter() {
        // for JPA
    }

    public Encounter(Long patientId, Long doctorId, Classification classification, String complaint,
                     String history, String examination, String diagnosis, DiagnosisStatus diagnosisStatus,
                     String treatment, String instructions, String notes) {
        this.patientId = patientId;
        this.doctorId = doctorId;
        this.classification = classification;
        this.complaint = complaint;
        this.history = history;
        this.examination = examination;
        this.diagnosis = diagnosis;
        this.diagnosisStatus = diagnosisStatus == null ? DiagnosisStatus.PROVISIONAL : diagnosisStatus;
        this.treatment = treatment;
        this.instructions = instructions;
        this.notes = notes;
    }

    public void setVitalSigns(VitalSigns vitalSigns) { this.vitalSigns = vitalSigns; }
    public void addPrescription(Prescription p) { prescriptions.add(p); }
    public void linkFollowUp(Long followUpId) { this.followUpId = followUpId; }

    public Long getId() { return id; }
    public Long getPatientId() { return patientId; }
    public Long getDoctorId() { return doctorId; }
    public Classification getClassification() { return classification; }
    public Long getFollowUpId() { return followUpId; }
    public LocalDateTime getVisitDateTime() { return visitDateTime; }
    public String getComplaint() { return complaint; }
    public String getHistory() { return history; }
    public String getExamination() { return examination; }
    public String getDiagnosis() { return diagnosis; }
    public DiagnosisStatus getDiagnosisStatus() { return diagnosisStatus; }
    public String getTreatment() { return treatment; }
    public String getInstructions() { return instructions; }
    public String getNotes() { return notes; }
    public VitalSigns getVitalSigns() { return vitalSigns; }
    public List<Prescription> getPrescriptions() { return prescriptions; }
}
