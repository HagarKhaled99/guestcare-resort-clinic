package com.resortclinic.backend.emergency;

import java.util.EnumSet;
import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import com.resortclinic.backend.emergency.EmergencyDtos.AlertDto;
import com.resortclinic.backend.emergency.EmergencyDtos.DeclineRequest;
import com.resortclinic.backend.emergency.EmergencyDtos.ReportRequest;
import com.resortclinic.backend.user.CurrentUserService;
import com.resortclinic.backend.user.User;

import jakarta.validation.Valid;

/**
 * Emergency alerts.
 *   POST  /api/emergencies                 nurse or patient – straight to the doctor
 *   POST  /api/emergencies/public          no login: the login-page button (guest) – straight to the doctor
 *   PATCH /api/emergencies/{id}/decline    doctor only: {"advice": "..."} – not an emergency, what to do instead
 *   GET   /api/emergencies/mine            patient: own reports with status and the doctor's answer
 *   GET   /api/emergencies                 doctor + nurse: all, newest first
 *   GET   /api/emergencies/active          doctor + nurse: not completed (doctor's banner)
 *   PATCH /api/emergencies/{id}/advance    doctor only: next status
 * Clinical feedback (Dec 2026): the nurse does not approve or decline reports – the doctor decides.
 * The doctor never reports – he receives. There is no DELETE: reports are only completed or declined.
 */
@RestController
@RequestMapping("/api/emergencies")
public class EmergencyController {

    private static final EnumSet<EmergencyAlert.Status> ACTIVE = EnumSet.of(
            EmergencyAlert.Status.PENDING_REVIEW, EmergencyAlert.Status.SENT, EmergencyAlert.Status.ACKNOWLEDGED, EmergencyAlert.Status.ON_THE_WAY);

    private final EmergencyAlertRepository alerts;
    private final CurrentUserService currentUser;

    public EmergencyController(EmergencyAlertRepository alerts, CurrentUserService currentUser) {
        this.alerts = alerts;
        this.currentUser = currentUser;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAnyRole('NURSE','PATIENT')")
    public AlertDto report(@Valid @RequestBody ReportRequest r, @AuthenticationPrincipal Jwt jwt) {
        User me = currentUser.require(jwt);
        EmergencyAlert.ReporterRole role = EmergencyAlert.ReporterRole.valueOf(me.getRole().name());
        return AlertDto.from(alerts.save(new EmergencyAlert(r.type().trim(), r.location().trim(),
                r.description(), r.phone(), r.photo(), me.getId(), role, me.getPatientId(), me.getFullName())));
    }

    @PostMapping("/public")
    @ResponseStatus(HttpStatus.CREATED)
    public AlertDto reportAsGuest(@Valid @RequestBody ReportRequest r) {
        return AlertDto.from(alerts.save(new EmergencyAlert(r.type().trim(), r.location().trim(),
                r.description(), r.phone(), r.photo(), null, EmergencyAlert.ReporterRole.GUEST, null, "Guest")));
    }

    @PatchMapping("/{id}/decline")
    @PreAuthorize("hasRole('DOCTOR')")
    @Transactional
    public AlertDto decline(@PathVariable Long id, @Valid @RequestBody DeclineRequest r, @AuthenticationPrincipal Jwt jwt) {
        EmergencyAlert alert = find(id);
        alert.decline(currentUser.require(jwt).getId(), r.advice());
        return AlertDto.from(alerts.save(alert));
    }

    @GetMapping("/mine")
    @PreAuthorize("hasRole('PATIENT')")
    public List<AlertDto> mine(@AuthenticationPrincipal Jwt jwt) {
        return alerts.findByReporterPatientIdOrderByCreatedAtDesc(currentUser.requirePatientId(jwt))
                .stream().map(AlertDto::from).toList();
    }

    @GetMapping
    @PreAuthorize("hasAnyRole('DOCTOR','NURSE')")
    public List<AlertDto> all() {
        return alerts.findAllByOrderByCreatedAtDesc().stream().map(AlertDto::from).toList();
    }

    @GetMapping("/active")
    @PreAuthorize("hasAnyRole('DOCTOR','NURSE')")
    public List<AlertDto> active() {
        return alerts.findByStatusInOrderByCreatedAtDesc(ACTIVE).stream().map(AlertDto::from).toList();
    }

    @PatchMapping("/{id}/advance")
    @PreAuthorize("hasRole('DOCTOR')")
    @Transactional
    public AlertDto advance(@PathVariable Long id, @AuthenticationPrincipal Jwt jwt) {
        EmergencyAlert alert = find(id);
        alert.advance(currentUser.require(jwt).getId());
        return AlertDto.from(alerts.save(alert));
    }

    private EmergencyAlert find(Long id) {
        return alerts.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Emergency " + id + " not found."));
    }
}
