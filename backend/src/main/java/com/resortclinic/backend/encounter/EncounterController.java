package com.resortclinic.backend.encounter;

import java.time.LocalDate;
import java.util.List;

import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.resortclinic.backend.encounter.EncounterDtos.CreateRequest;
import com.resortclinic.backend.encounter.EncounterDtos.EncounterDto;
import com.resortclinic.backend.encounter.EncounterDtos.VitalSignsDto;
import com.resortclinic.backend.user.CurrentUserService;

import jakarta.validation.Valid;

/**
 *   POST /api/encounters                      doctor: save an encounter (+ prescriptions, follow-up)
 *   GET  /api/encounters?date=2026-11-30      doctor + nurse: encounters of a day (default today)
 *   GET  /api/encounters/{id}
 *   PUT  /api/encounters/{id}/vital-signs     doctor + nurse: record / correct vital signs
 *   GET  /api/patients/{id}/encounters        visit history of one patient
 *   GET  /api/classifications                 the classification dropdown
 */
@RestController
public class EncounterController {

    private final EncounterService service;
    private final CurrentUserService currentUser;

    public EncounterController(EncounterService service, CurrentUserService currentUser) {
        this.service = service;
        this.currentUser = currentUser;
    }

    @PostMapping("/api/encounters")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasRole('DOCTOR')")
    public EncounterDto create(@Valid @RequestBody CreateRequest request, @AuthenticationPrincipal Jwt jwt) {
        return service.create(request, currentUser.require(jwt).getId());
    }

    @GetMapping("/api/encounters")
    @PreAuthorize("hasAnyRole('DOCTOR','NURSE')")
    public List<EncounterDto> onDay(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        if (from != null) {
            // a range (the browser loads the recent weeks for the schedule); at most one year at once
            LocalDate last = to == null ? LocalDate.now() : to;
            if (last.isBefore(from) || from.plusYears(1).isBefore(last)) {
                throw new org.springframework.web.server.ResponseStatusException(
                        org.springframework.http.HttpStatus.BAD_REQUEST, "Choose a range of at most one year.");
            }
            return service.between(from, last);
        }
        return service.onDay(date == null ? LocalDate.now() : date);
    }

    @GetMapping("/api/encounters/{id}")
    @PreAuthorize("hasAnyRole('DOCTOR','NURSE')")
    public EncounterDto get(@PathVariable Long id) {
        return service.getDto(id);
    }

    @PutMapping("/api/encounters/{id}/vital-signs")
    @PreAuthorize("hasAnyRole('DOCTOR','NURSE')")
    public EncounterDto vitalSigns(@PathVariable Long id, @Valid @RequestBody VitalSignsDto vitals) {
        return service.updateVitalSigns(id, vitals);
    }

    @GetMapping("/api/patients/{patientId}/encounters")
    @PreAuthorize("hasAnyRole('DOCTOR','NURSE')")
    public List<EncounterDto> forPatient(@PathVariable Long patientId) {
        return service.forPatient(patientId);
    }

    @GetMapping("/api/classifications")
    @PreAuthorize("hasAnyRole('DOCTOR','NURSE')")
    public List<String> classifications() {
        return service.classificationNames();
    }
}
