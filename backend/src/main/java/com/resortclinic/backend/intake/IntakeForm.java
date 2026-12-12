package com.resortclinic.backend.intake;

import java.time.LocalDate;
import java.time.LocalDateTime;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/** The entered answers of one signed paper intake form (table "intake_forms", Flyway V9). */
@Entity
@Table(name = "intake_forms")
public class IntakeForm {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "patient_id", nullable = false)
    private Long patientId;

    @Column(nullable = false)
    private String language;

    /** JSON text, see V9 migration. */
    @Column(nullable = false, columnDefinition = "TEXT")
    private String answers;

    @Column(name = "signed_date", nullable = false)
    private LocalDate signedDate;

    @Column(name = "entered_by")
    private Long enteredBy;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt = LocalDateTime.now();

    /** Filled in by the patient in the app (Flyway V17) – waits for the clinic to review it. */
    @Column(name = "submitted_by_patient", nullable = false)
    private boolean submittedByPatient = false;

    @Column(name = "verified_by")
    private Long verifiedBy;

    @Column(name = "verified_at")
    private LocalDateTime verifiedAt;

    protected IntakeForm() {
        // for JPA
    }

    public IntakeForm(Long patientId, String language, String answers, LocalDate signedDate, Long enteredBy) {
        this.patientId = patientId;
        this.language = language;
        this.answers = answers;
        this.signedDate = signedDate;
        this.enteredBy = enteredBy;
    }

    /** A form the patient filled in the app (not yet reviewed by the clinic). */
    public static IntakeForm byPatient(Long patientId, String language, String answers, Long patientUserId) {
        IntakeForm form = new IntakeForm(patientId, language, answers, LocalDate.now(), patientUserId);
        form.submittedByPatient = true;
        return form;
    }

    /** The nurse or doctor went through the answers with the patient. */
    public void verify(Long staffUserId) {
        this.verifiedBy = staffUserId;
        this.verifiedAt = LocalDateTime.now();
    }

    public boolean isSubmittedByPatient() { return submittedByPatient; }
    public boolean isVerified() { return !submittedByPatient || verifiedAt != null; }
    public Long getId() { return id; }
    public Long getPatientId() { return patientId; }
    public String getLanguage() { return language; }
    public String getAnswers() { return answers; }
    public LocalDate getSignedDate() { return signedDate; }
    public Long getEnteredBy() { return enteredBy; }
    public LocalDateTime getCreatedAt() { return createdAt; }
}
