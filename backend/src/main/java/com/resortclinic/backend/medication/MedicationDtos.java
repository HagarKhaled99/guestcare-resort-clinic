package com.resortclinic.backend.medication;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.util.List;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;

/** Request and response records of the medication API. */
public final class MedicationDtos {

    private MedicationDtos() {
    }

    /** Valid / Expiring Soon (within 6 months) / Expired / Low Stock (below the minimum). */
    public static String status(LocalDate expiry, int totalQuantity, int minQuantity, LocalDate today) {
        if (expiry.isBefore(today)) return "Expired";
        if (!expiry.isAfter(today.plusMonths(6))) return "Expiring Soon";
        if (totalQuantity < minQuantity) return "Low Stock";
        return "Valid";
    }

    /**
     * POST /api/medications – receive stock. If the medicine exists (same name) the batch is added to it;
     * if the batch number exists too, the quantity is added to that batch.
     * expiry is a month like "2027-05" (the batch expires at the end of that month).
     */
    public record ReceiveRequest(
            @NotBlank String name,
            @NotNull MedicationType type,
            @Min(0) Integer minQuantity,
            @NotBlank String batchNumber,
            @NotNull @Min(1) Integer quantity,
            @NotBlank @Pattern(regexp = "\\d{4}-\\d{2}", message = "expiry must look like 2027-05") String expiry) {

        public LocalDate expiryDate() {
            return YearMonth.parse(expiry).atEndOfMonth();
        }
    }

    /** POST /api/medications/batches/{id}/adjust – e.g. -5 "broken", -20 "disposed (expired)". */
    public record AdjustRequest(@NotNull Integer quantityChange, @NotBlank String reason) {
    }

    public record BatchDto(Long id, String batchNumber, int quantity, LocalDate expiryDate, String status) {
    }

    public record MedicationDto(Long id, String name, String type, int minQuantity, int totalQuantity,
                                String status, List<BatchDto> batches) {

        public static MedicationDto from(Medication m, LocalDate today) {
            int total = m.totalQuantity();
            List<BatchDto> batches = m.batchesByExpiry().stream()
                    .map(b -> new BatchDto(b.getId(), b.getBatchNumber(), b.getQuantity(), b.getExpiryDate(),
                            MedicationDtos.status(b.getExpiryDate(), total, m.getMinQuantity(), today)))
                    .toList();
            // the medicine shows the "worst" status of its batches that still have stock
            String overall = batches.stream().filter(b -> b.quantity() > 0).map(BatchDto::status)
                    .min((a, b) -> Integer.compare(rank(a), rank(b)))
                    .orElse(total < m.getMinQuantity() ? "Low Stock" : "Valid");
            return new MedicationDto(m.getId(), m.getName(), m.getType().label(), m.getMinQuantity(), total,
                    overall, batches);
        }

        private static int rank(String status) {
            return switch (status) {
                case "Expired" -> 0;
                case "Expiring Soon" -> 1;
                case "Low Stock" -> 2;
                default -> 3;
            };
        }
    }

    /** For the prescription box: only stock that is not expired. */
    public record AvailableDto(Long id, String name, String type, int available) {
    }

    public record MovementDto(Long id, String medication, String batchNumber, String type, int quantity,
                              Long userId, Long prescriptionId, String note, LocalDateTime createdAt) {

        public static MovementDto from(StockMovement s) {
            return new MovementDto(s.getId(), s.getBatch().getMedication().getName(), s.getBatch().getBatchNumber(),
                    s.getType().name(), s.getQuantity(), s.getUserId(), s.getPrescriptionId(), s.getNote(),
                    s.getCreatedAt());
        }
    }

    /** What was taken from which batch when a prescription was dispensed. */
    public record DispensedPortion(Long batchId, String batchNumber, int quantity) {
    }

    public record AlertDto(Long medicationId, String name, String batchNumber, int quantity,
                           LocalDate expiryDate, String status) {
    }
}
