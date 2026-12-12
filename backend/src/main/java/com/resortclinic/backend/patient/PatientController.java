package com.resortclinic.backend.patient;

import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.resortclinic.backend.user.CurrentUserService;

import jakarta.validation.Valid;

/**
 * Patient records. Doctor and nurse: everything. Patient: only their own record (/me).
 *   GET  /api/patients?q=anna     search by name, room or nationality
 *   GET  /api/patients/{id}
 *   POST /api/patients            register a patient
 *   PUT  /api/patients/{id}       edit a patient
 *   GET  /api/patients/me         (PATIENT) own record
 */
@RestController
@RequestMapping("/api/patients")
public class PatientController {

    private final PatientService service;
    private final CurrentUserService currentUser;

    public PatientController(PatientService service, CurrentUserService currentUser) {
        this.service = service;
        this.currentUser = currentUser;
    }

    @GetMapping
    @PreAuthorize("hasAnyRole('DOCTOR','NURSE')")
    public List<PatientDto> search(@RequestParam(required = false) String q) {
        return service.search(q).stream().map(PatientDto::from).toList();
    }

    @GetMapping("/me")
    @PreAuthorize("hasRole('PATIENT')")
    public PatientDto me(@AuthenticationPrincipal Jwt jwt) {
        return PatientDto.from(service.get(currentUser.requirePatientId(jwt)));
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasAnyRole('DOCTOR','NURSE')")
    public PatientDto get(@PathVariable Long id) {
        return PatientDto.from(service.get(id));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAnyRole('DOCTOR','NURSE')")
    public PatientDto create(@Valid @RequestBody PatientRequest request) {
        return PatientDto.from(service.create(request));
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAnyRole('DOCTOR','NURSE')")
    public PatientDto update(@PathVariable Long id, @Valid @RequestBody PatientRequest request) {
        return PatientDto.from(service.update(id, request));
    }
}
