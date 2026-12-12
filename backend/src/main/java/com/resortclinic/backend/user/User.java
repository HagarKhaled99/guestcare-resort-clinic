package com.resortclinic.backend.user;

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

/** Someone who can log in: doctor, nurse, patient or the hotel's system (table "users", Flyway V1 + V3 + V12). */
@Entity
@Table(name = "users")
public class User {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "full_name", nullable = false)
    private String fullName;

    @Column(nullable = false, unique = true)
    private String username;

    @Column(name = "password_hash", nullable = false)
    private String passwordHash;

    @Enumerated(EnumType.STRING)
    @JdbcTypeCode(SqlTypes.VARCHAR)
    @Column(nullable = false)
    private Role role;

    @Column(name = "phone_number")
    private String phoneNumber;

    /** Only for PATIENT users: the patient record this account belongs to. */
    @Column(name = "patient_id")
    private Long patientId;

    /** Room accounts are switched off between guests (check-out). Staff accounts are always active. */
    @Column(nullable = false)
    private boolean active = true;

    /** Room accounts: the guest's departure day – after it the account stops working by itself. */
    @Column(name = "check_out_date")
    private LocalDate checkOutDate;

    /** After a reset by the clinic the user signs in with a temporary password and must choose a new one. */
    @Column(name = "must_change_password", nullable = false)
    private boolean mustChangePassword = false;

    /** HOTEL accounts: the hotel this reception works for ("SR", "CB", "DR"); null = all hotels (Flyway V14). */
    @Column(name = "hotel_code")
    private String hotelCode;

    @Column(name = "created_at", insertable = false, updatable = false)
    private LocalDateTime createdAt;

    protected User() {
        // for JPA
    }

    public User(String fullName, String username, String passwordHash, Role role) {
        this.fullName = fullName;
        this.username = username;
        this.passwordHash = passwordHash;
        this.role = role;
    }

    /** A patient account: username = phone number, linked to one patient record. */
    public static User patientAccount(String fullName, String username, String passwordHash, Long patientId) {
        User user = new User(fullName, username, passwordHash, Role.PATIENT);
        user.patientId = patientId;
        user.phoneNumber = username;
        return user;
    }

    /** Not a real BCrypt hash, so no password ever matches it (used for an empty room). */
    public static final String NO_PASSWORD = "!";

    /** A new, empty room account (the hotel checks a guest in to a room the clinic did not know yet). */
    public static User emptyRoom(String roomId) {
        User room = new User("Room " + roomId.toUpperCase(), roomId.toLowerCase(), NO_PASSWORD, Role.PATIENT);
        room.active = false;
        return room;
    }

    public String getHotelCode() {
        return hotelCode;
    }

    public boolean isRoomAccount() {
        return role == Role.PATIENT && phoneNumber == null;
    }

    /** Check-in: link the guest, set the password chosen at the desk, remember the departure day. */
    public void checkIn(Long guestPatientId, String guestName, String passwordHash, LocalDate departure) {
        this.patientId = guestPatientId;
        this.fullName = guestName;
        this.passwordHash = passwordHash;
        this.checkOutDate = departure;
        this.active = true;
        this.mustChangePassword = false;
    }

    /** Check-out: account off, guest link back to NULL, password cleared – the next guest starts clean. */
    public void checkOut() {
        this.patientId = null;
        this.fullName = "Room " + username.toUpperCase();
        this.passwordHash = NO_PASSWORD;
        this.checkOutDate = null;
        this.active = false;
    }

    /** The hotel changed the guest's departure day: the login works until the end of that day. */
    public void changeCheckOutDate(LocalDate departure) {
        this.checkOutDate = departure;
    }

    /** New password chosen by the user (temporary = false) or a temporary one set by the clinic (temporary = true). */
    public void changePassword(String newPasswordHash, boolean temporary) {
        this.passwordHash = newPasswordHash;
        this.mustChangePassword = temporary;
    }

    /** Active and (for room accounts) the departure day has not passed. */
    public boolean canLogIn(LocalDate today) {
        return active && (checkOutDate == null || !today.isAfter(checkOutDate));
    }

    public Long getId() { return id; }
    public String getFullName() { return fullName; }
    public String getUsername() { return username; }
    public String getPasswordHash() { return passwordHash; }
    public Role getRole() { return role; }
    public String getPhoneNumber() { return phoneNumber; }
    public Long getPatientId() { return patientId; }
    public boolean isActive() { return active; }
    public LocalDate getCheckOutDate() { return checkOutDate; }
    public boolean isMustChangePassword() { return mustChangePassword; }
    public LocalDateTime getCreatedAt() { return createdAt; }
}
