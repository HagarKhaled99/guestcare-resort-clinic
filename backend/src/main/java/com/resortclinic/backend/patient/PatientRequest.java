package com.resortclinic.backend.patient;

import java.time.LocalDate;

import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PastOrPresent;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * Body of POST /api/patients and PUT /api/patients/{id}.
 * There is no "age" field on purpose (TA comment 3) – it comes from dateOfBirth.
 */
public record PatientRequest(
        @NotBlank @Size(max = 100) String fullName,
        @NotNull @PastOrPresent(message = "Date of birth cannot be in the future") LocalDate dateOfBirth,
        @NotBlank @Pattern(regexp = "(?i)FEMALE|MALE", message = "Sex must be FEMALE or MALE") String sex,
        @NotBlank @Size(max = 60) String nationality,
        @Pattern(regexp = "^\\+\\d{1,4} \\d{6,12}$", message = "Phone must look like +20 1001234567")
        String phone,
        @Size(max = 200) String address,
        @Pattern(regexp = "(?i)GUEST|STAFF|NON_GUEST", message = "Patient type must be GUEST, STAFF or NON_GUEST") String patientType,
        @Size(max = 100) String placeOfStay,
        @Size(max = 20) String room,
        @Size(max = 500) String allergies,
        @Size(max = 500) String chronicDiseases,
        @Size(max = 500) String currentMedicines,
        @Pattern(regexp = "en|ar|de|it|ru|pl", message = "Language must be en, ar, de, it, ru or pl") String language,
        LocalDate arrivalDate,
        LocalDate departureDate) {

    /** A stay cannot end before it starts. */
    @AssertTrue(message = "The departure date cannot be before the arrival date")
    public boolean isStayInOrder() {
        return arrivalDate == null || departureDate == null || !departureDate.isBefore(arrivalDate);
    }
}
