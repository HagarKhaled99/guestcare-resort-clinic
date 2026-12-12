package com.resortclinic.backend.followup;

import java.time.LocalDate;
import java.time.LocalTime;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public final class FollowUpDtos {

    private FollowUpDtos() {
    }

    /** POST /api/follow-ups (staff). */
    public record CreateRequest(@NotNull Long patientId, @NotNull LocalDate date, @NotNull LocalTime time,
                                @NotBlank @Size(max = 300) String reason) {
    }

    /** POST /api/appointments (patient booking). */
    public record BookingRequest(@NotNull LocalDate date, @NotNull LocalTime time,
                                 @NotBlank @Size(max = 300) String reason) {
    }

    /** PATCH /api/follow-ups/{id}/reschedule. */
    public record RescheduleRequest(@NotNull LocalDate date, @NotNull LocalTime time) {
    }

    public record FollowUpDto(Long id, Long patientId, Long encounterId, String source, LocalDate date,
                              String time, String reason, String status, String displayStatus, Long rebookedAs) {

        public static FollowUpDto from(FollowUp f, LocalDate today) {
            return new FollowUpDto(f.getId(), f.getPatientId(), f.getEncounterId(), f.getSource().name(),
                    f.getDate(), f.getTime().toString().substring(0, 5), f.getReason(), f.getStatus().name(),
                    f.displayStatus(today), f.getRebookedAs());
        }
    }
}
