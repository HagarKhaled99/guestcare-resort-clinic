package com.resortclinic.backend.hotel;

import java.time.LocalDate;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PastOrPresent;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** What the hotel's system sends to /api/hotel/... and what it gets back (owner: Hagar). */
public final class HotelDtos {

    private HotelDtos() {
    }

    /** The person as the hotel registered them (passport details). Same rules as the patient form. */
    public record Person(
            @NotBlank @Size(max = 100) String fullName,
            @NotNull @PastOrPresent(message = "Date of birth cannot be in the future") LocalDate dateOfBirth,
            @NotBlank @Pattern(regexp = "(?i)FEMALE|MALE", message = "Sex must be FEMALE or MALE") String sex,
            @NotBlank @Size(max = 60) String nationality,
            @Pattern(regexp = "^\\+\\d{1,4} \\d{6,12}$", message = "Phone must look like +20 1001234567") String phone,
            @Size(max = 200) String address,
            @Pattern(regexp = "en|ar|de|it|ru|pl", message = "Language must be en, ar, de, it, ru or pl") String language) {
    }

    /**
     * POST /api/hotel/check-in. roomId = hotel code + room number, e.g. "SR-214".
     * password = the one the guest chose at the desk; empty = the clinic makes a temporary 6-digit one.
     */
    public record CheckInRequest(
            @NotBlank @Pattern(regexp = "(?i)^[a-z]{2}-\\d{2,4}$", message = "Room must look like SR-214") String roomId,
            @NotNull @Valid Person guest,
            @NotNull LocalDate arrivalDate,
            @NotNull LocalDate departureDate,
            @Size(min = 4, max = 64, message = "The password needs at least 4 characters") String password) {
    }

    /** newPatientRecord = false when the clinic already knew the guest (same name and date of birth). */
    public record CheckInResult(String roomId, String hotel, Long patientId, String guestName, boolean newPatientRecord,
                                LocalDate checkOutDate, String temporaryPassword) {
    }

    /** POST /api/hotel/rooms/{roomId}/departure – the stay is extended or shortened. */
    public record DepartureRequest(@NotNull LocalDate departureDate) {
    }

    /** POST /api/hotel/employees – a resort employee gets a portal account (username = phone number). */
    public record EmployeeRequest(@NotNull @Valid Person person,
                                  @Size(max = 100) String housing,
                                  @Size(max = 20) String room) {
    }

    public record EmployeeResult(Long patientId, String name, boolean newPatientRecord, String username,
                                 String temporaryPassword) {
    }
}
