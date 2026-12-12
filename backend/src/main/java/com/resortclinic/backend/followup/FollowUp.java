package com.resortclinic.backend.followup;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;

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

/** A planned visit (table "follow_ups", Flyway V7). */
@Entity
@Table(name = "follow_ups")
public class FollowUp {

    /** OVERDUE and TODAY are not stored – they are calculated (see {@link #displayStatus}). */
    public enum Status { REQUESTED, UPCOMING, COMPLETED, MISSED, DECLINED }

    /** Created during an encounter (doctor), by staff on the Follow-Ups page, or booked by the patient. */
    public enum Source { ENCOUNTER, STAFF, PATIENT_BOOKING }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "patient_id", nullable = false)
    private Long patientId;

    @Column(name = "encounter_id")
    private Long encounterId;

    @Enumerated(EnumType.STRING)
    @JdbcTypeCode(SqlTypes.VARCHAR)
    @Column(nullable = false)
    private Source source;

    @Column(name = "appointment_date", nullable = false)
    private LocalDate date;

    @Column(name = "appointment_time", nullable = false)
    private LocalTime time;

    @Column(nullable = false)
    private String reason;

    @Enumerated(EnumType.STRING)
    @JdbcTypeCode(SqlTypes.VARCHAR)
    @Column(nullable = false)
    private Status status;

    @Column(name = "booked_slot", unique = true)
    private String bookedSlot;

    /** Missed appointment that the patient booked again: id of the new booking. */
    @Column(name = "rebooked_as")
    private Long rebookedAs;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt = LocalDateTime.now();

    protected FollowUp() {
        // for JPA
    }

    public FollowUp(Long patientId, Long encounterId, Source source, LocalDate date, LocalTime time,
                    String reason, Status status) {
        this.patientId = patientId;
        this.encounterId = encounterId;
        this.source = source;
        this.reason = reason;
        this.status = status;
        moveTo(date, time);
    }

    public static String slotKey(LocalDate date, LocalTime time) {
        return date + "T" + time.toString().substring(0, 5);
    }

    /** What the Follow-Ups page shows: OVERDUE = date passed and still UPCOMING (calculated, never stored). */
    public String displayStatus(LocalDate today) {
        if (status == Status.UPCOMING) {
            if (date.isBefore(today)) return "OVERDUE";
            if (date.isEqual(today)) return "TODAY";
        }
        return status.name();
    }

    public void confirm() {
        requireStatus(Status.REQUESTED);
        status = Status.UPCOMING;
    }

    public void decline() {
        requireStatus(Status.REQUESTED);
        status = Status.DECLINED;
        bookedSlot = null;   // the slot is free again
    }

    public void markMissed() {
        requireStatus(Status.UPCOMING);
        status = Status.MISSED;
    }

    /** Staff: "missed" was chosen by mistake – the appointment is upcoming again. */
    public void undoMissed() {
        requireStatus(Status.MISSED);
        requireNotRebooked();
        status = Status.UPCOMING;
    }

    /**
     * Staff move the appointment. Upcoming and requested ones keep their status; a missed one gets the
     * new time and is upcoming again. Completed, declined or already rebooked ones cannot be moved.
     */
    public void reschedule(LocalDate newDate, LocalTime newTime) {
        if (status == Status.COMPLETED || status == Status.DECLINED) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "A " + status + " follow-up cannot be moved.");
        }
        if (status == Status.MISSED) {
            requireNotRebooked();
            status = Status.UPCOMING;
        }
        moveTo(newDate, newTime);
    }

    /** Patient booked this missed appointment again: remember the new booking (this one stays MISSED). */
    public void markRebooked(Long newBookingId) {
        requireStatus(Status.MISSED);
        requireNotRebooked();
        rebookedAs = newBookingId;
    }

    private void requireNotRebooked() {
        if (rebookedAs != null) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "This missed appointment was already booked again.");
        }
    }

    /** "Start visit": the new encounter is linked and the follow-up is completed. */
    public void complete(Long encounterIdOfVisit) {
        if (status != Status.UPCOMING && status != Status.REQUESTED) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Follow-up is already " + status + ".");
        }
        status = Status.COMPLETED;
        if (encounterId == null) {
            encounterId = encounterIdOfVisit;
        }
    }

    public final void moveTo(LocalDate newDate, LocalTime newTime) {
        this.date = newDate;
        this.time = newTime;
        this.bookedSlot = slotKey(newDate, newTime);
    }

    private void requireStatus(Status expected) {
        if (status != expected) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Only " + expected + " follow-ups can do this (this one is " + status + ").");
        }
    }

    public Long getId() { return id; }
    public Long getRebookedAs() { return rebookedAs; }
    public Long getPatientId() { return patientId; }
    public Long getEncounterId() { return encounterId; }
    public Source getSource() { return source; }
    public LocalDate getDate() { return date; }
    public LocalTime getTime() { return time; }
    public String getReason() { return reason; }
    public Status getStatus() { return status; }
    public String getBookedSlot() { return bookedSlot; }
    public LocalDateTime getCreatedAt() { return createdAt; }
}
