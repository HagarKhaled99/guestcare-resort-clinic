package com.resortclinic.backend.emergency;

import java.time.LocalDateTime;

import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/** One emergency report (table "emergency_alerts", Flyway V6). Never deleted, only completed or declined. */
@Entity
@Table(name = "emergency_alerts")
public class EmergencyAlert {

    /**
     * Every report goes straight to the doctor (clinical feedback, Dec 2026: the nurse does not triage).
     * Doctor: SENT -> ACKNOWLEDGED -> ON_THE_WAY -> COMPLETED, or SENT -> DECLINED ("not an emergency" + advice).
     * PENDING_REVIEW is kept only for old rows; Flyway V19 moved them all to SENT.
     */
    public enum Status {
        PENDING_REVIEW, DECLINED, SENT, ACKNOWLEDGED, ON_THE_WAY, COMPLETED;

        /** The next step for the doctor, or null when the doctor cannot move it. */
        public Status nextForDoctor() {
            return switch (this) {
                case SENT -> ACKNOWLEDGED;
                case ACKNOWLEDGED -> ON_THE_WAY;
                case ON_THE_WAY -> COMPLETED;
                default -> null;
            };
        }
    }

    /** Who reported it. GUEST = the login-page button, without an account. */
    public enum ReporterRole { DOCTOR, NURSE, PATIENT, GUEST }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private String type;

    @Column(nullable = false)
    private String location;

    private String description;
    private String phone;

    /** Photo of the incident as an image data URL (data:image/jpeg;base64,...). Optional: patients and guests may send one. */
    @Column(length = 1_000_000)
    private String photo;

    @Column(name = "reported_by")
    private Long reportedBy;

    /** Name shown to the nurse and the doctor (the user's name, or "Guest" without an account). */
    @Column(name = "reporter_name")
    private String reporterName;

    @Enumerated(EnumType.STRING)
    @JdbcTypeCode(SqlTypes.VARCHAR)
    @Column(name = "reporter_role", nullable = false)
    private ReporterRole reporterRole;

    @Column(name = "reporter_patient_id")
    private Long reporterPatientId;

    @Enumerated(EnumType.STRING)
    @JdbcTypeCode(SqlTypes.VARCHAR)
    @Column(nullable = false)
    private Status status;

    /** The doctor's answer when he declines (column name kept from V6, when the nurse answered). */
    @Column(name = "nurse_advice")
    private String nurseAdvice;

    @Column(name = "reviewed_by")
    private Long reviewedBy;

    @Column(name = "reviewed_at")
    private LocalDateTime reviewedAt;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt = LocalDateTime.now();

    @Column(name = "acknowledged_at")
    private LocalDateTime acknowledgedAt;

    @Column(name = "on_the_way_at")
    private LocalDateTime onTheWayAt;

    @Column(name = "completed_at")
    private LocalDateTime completedAt;

    @Column(name = "last_updated_by")
    private Long lastUpdatedBy;

    protected EmergencyAlert() {
        // for JPA
    }

    /** Every report – nurse, patient or guest – goes straight to the doctor. */
    public EmergencyAlert(String type, String location, String description, String phone, String photo,
                          Long reportedBy, ReporterRole reporterRole, Long reporterPatientId, String reporterName) {
        this.type = type;
        this.reporterName = reporterName;
        this.location = location;
        this.description = description;
        this.phone = phone;
        this.photo = photo;
        this.reportedBy = reportedBy;
        this.reporterRole = reporterRole;
        this.reporterPatientId = reporterPatientId;
        this.status = Status.SENT;
    }

    /** Doctor: not an emergency – the patient gets his answer on what to do. Only before he acknowledged it. */
    public void decline(Long doctorId, String advice) {
        if (status != Status.SENT && status != Status.PENDING_REVIEW) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "This report was already answered.");
        }
        if (advice == null || advice.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Write what the patient should do.");
        }
        status = Status.DECLINED;
        nurseAdvice = advice.trim();
        reviewedBy = doctorId;
        reviewedAt = LocalDateTime.now();
    }

    /** Doctor: moves to the next status and stores when and by whom. */
    public void advance(Long userId) {
        Status next = (status == Status.PENDING_REVIEW ? Status.SENT : status).nextForDoctor();
        if (next == null) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    status == Status.COMPLETED ? "This emergency is already completed."
                            : "This report was answered as not an emergency.");
        }
        LocalDateTime now = LocalDateTime.now();
        switch (next) {
            case ACKNOWLEDGED -> acknowledgedAt = now;
            case ON_THE_WAY -> onTheWayAt = now;
            case COMPLETED -> completedAt = now;
            default -> { }
        }
        status = next;
        lastUpdatedBy = userId;
    }

    public Long getId() { return id; }
    public String getType() { return type; }
    public String getLocation() { return location; }
    public String getDescription() { return description; }
    public String getPhone() { return phone; }
    public String getPhoto() { return photo; }
    public Long getReportedBy() { return reportedBy; }
    public String getReporterName() { return reporterName; }
    public ReporterRole getReporterRole() { return reporterRole; }
    public Long getReporterPatientId() { return reporterPatientId; }
    public Status getStatus() { return status; }
    public String getNurseAdvice() { return nurseAdvice; }
    public Long getReviewedBy() { return reviewedBy; }
    public LocalDateTime getReviewedAt() { return reviewedAt; }
    public LocalDateTime getCreatedAt() { return createdAt; }
    public LocalDateTime getAcknowledgedAt() { return acknowledgedAt; }
    public LocalDateTime getOnTheWayAt() { return onTheWayAt; }
    public LocalDateTime getCompletedAt() { return completedAt; }
    public Long getLastUpdatedBy() { return lastUpdatedBy; }
}
