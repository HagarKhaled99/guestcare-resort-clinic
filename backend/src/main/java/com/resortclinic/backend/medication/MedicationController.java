package com.resortclinic.backend.medication;

import java.time.LocalDate;
import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.resortclinic.backend.medication.MedicationDtos.AdjustRequest;
import com.resortclinic.backend.medication.MedicationDtos.AlertDto;
import com.resortclinic.backend.medication.MedicationDtos.AvailableDto;
import com.resortclinic.backend.medication.MedicationDtos.BatchDto;
import com.resortclinic.backend.medication.MedicationDtos.MedicationDto;
import com.resortclinic.backend.medication.MedicationDtos.MovementDto;
import com.resortclinic.backend.medication.MedicationDtos.ReceiveRequest;
import com.resortclinic.backend.user.CurrentUserService;

import jakarta.validation.Valid;

/**
 * Medication inventory. Doctor: view. Nurse: view + add/adjust stock (role table, section 2).
 *   GET  /api/medications                       all medicines with batches and status
 *   GET  /api/medications/available             for the prescription box (not expired, quantity > 0)
 *   GET  /api/medications/alerts                expired / expiring soon / low stock
 *   GET  /api/medications/movements             stock history
 *   POST /api/medications                       receive stock (new medicine / new batch / more units)
 *   POST /api/medications/batches/{id}/adjust   manual correction
 */
@RestController
@RequestMapping("/api/medications")
public class MedicationController {

    private final MedicationService service;
    private final CurrentUserService currentUser;

    public MedicationController(MedicationService service, CurrentUserService currentUser) {
        this.service = service;
        this.currentUser = currentUser;
    }

    @GetMapping
    @PreAuthorize("hasAnyRole('DOCTOR','NURSE')")
    public List<MedicationDto> list() {
        return service.list(LocalDate.now());
    }

    @GetMapping("/available")
    @PreAuthorize("hasAnyRole('DOCTOR','NURSE')")
    public List<AvailableDto> available() {
        return service.available(LocalDate.now());
    }

    @GetMapping("/alerts")
    @PreAuthorize("hasAnyRole('DOCTOR','NURSE')")
    public List<AlertDto> alerts() {
        return service.alerts(LocalDate.now());
    }

    @GetMapping("/movements")
    @PreAuthorize("hasAnyRole('DOCTOR','NURSE')")
    public List<MovementDto> movements() {
        return service.movements().stream().map(MovementDto::from).toList();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasRole('NURSE')")
    public MedicationDto receive(@Valid @RequestBody ReceiveRequest request, @AuthenticationPrincipal Jwt jwt) {
        Medication saved = service.receive(request, currentUser.require(jwt).getId());
        return MedicationDto.from(saved, LocalDate.now());
    }

    @PostMapping("/batches/{batchId}/adjust")
    @PreAuthorize("hasRole('NURSE')")
    public BatchDto adjust(@PathVariable Long batchId, @Valid @RequestBody AdjustRequest request,
                           @AuthenticationPrincipal Jwt jwt) {
        MedicationBatch b = service.adjust(batchId, request.quantityChange(), request.reason(),
                currentUser.require(jwt).getId());
        return new BatchDto(b.getId(), b.getBatchNumber(), b.getQuantity(), b.getExpiryDate(), null);
    }
}
