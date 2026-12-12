package com.resortclinic.backend.stay;

import java.time.LocalDate;
import java.time.LocalDateTime;

import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/**
 * One hotel stay of a guest (table guest_stays, Flyway V13; owner: Hagar). Opened at check-in, closed at check-out –
 * never deleted, so every stay stays in the database. The patient record itself is not moved: visits, prescriptions
 * and follow-ups keep pointing to it, and a guest who comes back is the same patient with one more stay.
 */
@Entity
@Table(name = "guest_stays")
public class GuestStay {

    /** HOTEL = checked out by the reception on the departure day, EARLY = before it, AUTOMATIC = by the night job. */
    public enum CheckOutType { HOTEL, EARLY, AUTOMATIC }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "patient_id", nullable = false)
    private Long patientId;

    @Column(name = "room_account_id")
    private Long roomAccountId;

    @Column(nullable = false)
    private String room;

    @Column(nullable = false)
    private String hotel;

    @Column(name = "arrival_date", nullable = false)
    private LocalDate arrivalDate;

    @Column(name = "planned_departure", nullable = false)
    private LocalDate plannedDeparture;

    @Column(name = "checked_in_at", nullable = false)
    private LocalDateTime checkedInAt = LocalDateTime.now();

    @Column(name = "checked_out_at")
    private LocalDateTime checkedOutAt;

    @Enumerated(EnumType.STRING)
    @JdbcTypeCode(SqlTypes.VARCHAR)
    @Column(name = "check_out_type")
    private CheckOutType checkOutType;

    protected GuestStay() {
        // for JPA
    }

    public GuestStay(Long patientId, Long roomAccountId, String room, String hotel, LocalDate arrivalDate, LocalDate plannedDeparture) {
        this.patientId = patientId;
        this.roomAccountId = roomAccountId;
        this.room = room.toUpperCase();
        this.hotel = hotel;
        this.arrivalDate = arrivalDate;
        this.plannedDeparture = plannedDeparture;
    }

    /** The guest leaves. The type follows from the day: before the planned departure = EARLY. */
    public void checkOut(LocalDateTime when, boolean automatic) {
        this.checkedOutAt = when;
        this.checkOutType = automatic ? CheckOutType.AUTOMATIC
                : when.toLocalDate().isBefore(plannedDeparture) ? CheckOutType.EARLY : CheckOutType.HOTEL;
    }

    public void changePlannedDeparture(LocalDate departure) {
        this.plannedDeparture = departure;
    }

    public boolean isOpen() { return checkedOutAt == null; }
    public Long getId() { return id; }
    public Long getPatientId() { return patientId; }
    public Long getRoomAccountId() { return roomAccountId; }
    public String getRoom() { return room; }
    public String getHotel() { return hotel; }
    public LocalDate getArrivalDate() { return arrivalDate; }
    public LocalDate getPlannedDeparture() { return plannedDeparture; }
    public LocalDateTime getCheckedInAt() { return checkedInAt; }
    public LocalDateTime getCheckedOutAt() { return checkedOutAt; }
    public CheckOutType getCheckOutType() { return checkOutType; }
}
