package com.resortclinic.backend.emergency;

import java.time.LocalDateTime;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public final class EmergencyDtos {

    private EmergencyDtos() {
    }

    /**
     * Body of POST /api/emergencies and POST /api/emergencies/public. Type and location are mandatory.
     * Patients and guests may add a photo of the incident (an image data URL, about 1 MB at most); it is optional,
     * so a report is never held up (chest pain or low blood sugar has nothing to photograph).
     */
    public record ReportRequest(
            @NotBlank @Size(max = 60) String type,
            @NotBlank @Size(max = 150) String location,
            @Size(max = 500) String description,
            @Size(max = 30) String phone,
            @Size(max = 1_000_000, message = "The photo is too large.")
            @Pattern(regexp = "data:image/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+", message = "The photo must be a JPEG, PNG, WebP or GIF image.")
            String photo) {
    }

    /** Body of PATCH /api/emergencies/{id}/decline: what the patient should do instead. */
    public record DeclineRequest(@NotBlank(message = "Write what the patient should do.") @Size(max = 500) String advice) {
    }

    public record AlertDto(Long id, String type, String location, String description, String phone, String photo,
                           String reporterRole, boolean reportedByPatient, String reportedBy, Long reporterPatientId,
                           String status, String nurseAdvice,
                           LocalDateTime createdAt, LocalDateTime reviewedAt, LocalDateTime acknowledgedAt,
                           LocalDateTime onTheWayAt, LocalDateTime completedAt) {

        public static AlertDto from(EmergencyAlert a) {
            boolean byPatient = a.getReporterRole() == EmergencyAlert.ReporterRole.PATIENT
                    || a.getReporterRole() == EmergencyAlert.ReporterRole.GUEST;
            return new AlertDto(a.getId(), a.getType(), a.getLocation(), a.getDescription(), a.getPhone(), a.getPhoto(),
                    a.getReporterRole().name(), byPatient, a.getReporterName(), a.getReporterPatientId(),
                    a.getStatus().name(), a.getNurseAdvice(),
                    a.getCreatedAt(), a.getReviewedAt(), a.getAcknowledgedAt(), a.getOnTheWayAt(), a.getCompletedAt());
        }
    }
}
