package com.resortclinic.backend.encounter;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public final class EncounterDtos {

    private EncounterDtos() {
    }

    public record VitalSignsDto(
            BigDecimal temperature,
            @Min(50) @Max(260) Integer systolic,
            @Min(30) @Max(160) Integer diastolic,
            @Min(20) @Max(250) Integer pulse,
            @Min(5) @Max(60) Integer respiratoryRate,
            @Min(50) @Max(100) Integer spo2,
            BigDecimal weight) {
    }

    /** One line of the prescription box (TA comments 7 and 9). */
    public record PrescriptionRequest(@NotNull Long medicationId, @NotNull @Min(1) Integer quantity,
                                      @Size(max = 60) String dose, @Size(max = 60) String frequency,
                                      @Min(1) Integer durationDays) {
    }

    /** "Follow-up: Yes" in the encounter form. Saved once, in the shared follow-up list. */
    public record FollowUpRequest(@NotNull LocalDate date, @NotNull LocalTime time,
                                  @NotBlank @Size(max = 300) String reason) {
    }

    /**
     * POST /api/encounters. Patient, complaint, classification and diagnosis are mandatory.
     * fromFollowUpId is set when the visit was opened with "Start visit" on the Follow-Ups page.
     */
    public record CreateRequest(
            @NotNull Long patientId,
            @NotBlank @Size(max = 500) String complaint,
            @Size(max = 1000) String history,
            @Size(max = 1000) String examination,
            @NotBlank String classification,
            @NotBlank @Size(max = 200) String diagnosis,
            Encounter.DiagnosisStatus diagnosisStatus,
            @Size(max = 1000) String treatment,
            @Size(max = 1000) String instructions,
            @Size(max = 1000) String notes,
            @Valid VitalSignsDto vitalSigns,
            @Valid List<PrescriptionRequest> prescriptions,
            @Valid FollowUpRequest followUp,
            Long fromFollowUpId) {
    }

    public record PrescriptionDto(Long id, Long medicationId, String medicationName, int quantity, String dose,
                                  String frequency, Integer durationDays) {
    }

    public record EncounterDto(
            Long id, Long patientId, Long doctorId, LocalDateTime visitDateTime, String classification,
            String complaint, String history, String examination, String diagnosis, String diagnosisStatus,
            String treatment, String instructions, String notes, VitalSignsDto vitalSigns,
            List<String> vitalSignWarnings, List<PrescriptionDto> prescriptions,
            Long fromFollowUpId, Long plannedFollowUpId, List<String> warnings) {
    }
}
