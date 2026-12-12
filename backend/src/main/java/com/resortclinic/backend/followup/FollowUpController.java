package com.resortclinic.backend.followup;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;

import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.resortclinic.backend.followup.FollowUpDtos.BookingRequest;
import com.resortclinic.backend.followup.FollowUpDtos.CreateRequest;
import com.resortclinic.backend.followup.FollowUpDtos.FollowUpDto;
import com.resortclinic.backend.followup.FollowUpDtos.RescheduleRequest;
import com.resortclinic.backend.user.CurrentUserService;

import jakarta.validation.Valid;

/**
 * Staff (doctor + nurse):
 *   GET   /api/follow-ups?status=OVERDUE        all, or filtered by (display) status
 *   POST  /api/follow-ups                       new follow-up (409 if the slot is taken)
 *   PATCH /api/follow-ups/{id}/confirm          REQUESTED -> UPCOMING
 *   PATCH /api/follow-ups/{id}/decline          REQUESTED -> DECLINED (slot freed)
 *   PATCH /api/follow-ups/{id}/missed           UPCOMING  -> MISSED
 *   PATCH /api/follow-ups/{id}/reschedule       new date + time
 *   GET   /api/patients/{id}/follow-ups         one patient's follow-ups (patient profile)
 * Patient portal:
 *   GET   /api/appointments/free-slots?date=    free clinic slots of a day (any logged-in user)
 *   POST  /api/appointments                     book (status REQUESTED)
 *   GET   /api/appointments/mine                own appointments
 */
@RestController
public class FollowUpController {

    private final FollowUpService service;
    private final CurrentUserService currentUser;

    public FollowUpController(FollowUpService service, CurrentUserService currentUser) {
        this.service = service;
        this.currentUser = currentUser;
    }

    private static FollowUpDto dto(FollowUp f) {
        return FollowUpDto.from(f, LocalDate.now());
    }

    @GetMapping("/api/follow-ups")
    @PreAuthorize("hasAnyRole('DOCTOR','NURSE')")
    public List<FollowUpDto> list(@RequestParam(required = false) String status) {
        return service.all().stream().map(FollowUpController::dto)
                .filter(f -> status == null || status.equalsIgnoreCase(f.displayStatus()))
                .toList();
    }

    @GetMapping("/api/patients/{patientId}/follow-ups")
    @PreAuthorize("hasAnyRole('DOCTOR','NURSE')")
    public List<FollowUpDto> forPatient(@PathVariable Long patientId) {
        return service.forPatient(patientId).stream().map(FollowUpController::dto).toList();
    }

    @PostMapping("/api/follow-ups")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAnyRole('DOCTOR','NURSE')")
    public FollowUpDto create(@Valid @RequestBody CreateRequest r) {
        return dto(service.createByStaff(r.patientId(), r.date(), r.time(), r.reason()));
    }

    @PatchMapping("/api/follow-ups/{id}/confirm")
    @PreAuthorize("hasAnyRole('DOCTOR','NURSE')")
    public FollowUpDto confirm(@PathVariable Long id) {
        return dto(service.confirm(id));
    }

    @PatchMapping("/api/follow-ups/{id}/decline")
    @PreAuthorize("hasAnyRole('DOCTOR','NURSE')")
    public FollowUpDto decline(@PathVariable Long id) {
        return dto(service.decline(id));
    }

    @PatchMapping("/api/follow-ups/{id}/missed")
    @PreAuthorize("hasAnyRole('DOCTOR','NURSE')")
    public FollowUpDto missed(@PathVariable Long id) {
        return dto(service.markMissed(id));
    }

    @PatchMapping("/api/follow-ups/{id}/reschedule")
    @PreAuthorize("hasAnyRole('DOCTOR','NURSE')")
    public FollowUpDto reschedule(@PathVariable Long id, @Valid @RequestBody RescheduleRequest r) {
        return dto(service.reschedule(id, r.date(), r.time()));
    }

    @PatchMapping("/api/follow-ups/{id}/undo-missed")
    @PreAuthorize("hasAnyRole('DOCTOR','NURSE')")
    public FollowUpDto undoMissed(@PathVariable Long id) {
        return dto(service.undoMissed(id));
    }

    /** Patient: book one of her/his MISSED appointments again (body: the new date and time). */
    @PostMapping("/api/appointments/{id}/rebook")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasRole('PATIENT')")
    public FollowUpDto rebook(@PathVariable Long id, @Valid @RequestBody RescheduleRequest r, @AuthenticationPrincipal Jwt jwt) {
        Long patientId = currentUser.requirePatientId(jwt);
        return dto(service.rebookMissed(patientId, id, r.date(), r.time(), LocalDate.now()));
    }

    @GetMapping("/api/appointments/free-slots")
    public List<String> freeSlots(@RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date) {
        return service.freeSlots(date, LocalDate.now(), LocalTime.now());
    }

    @PostMapping("/api/appointments")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasRole('PATIENT')")
    public FollowUpDto book(@Valid @RequestBody BookingRequest r, @AuthenticationPrincipal Jwt jwt) {
        Long patientId = currentUser.requirePatientId(jwt);
        return dto(service.book(patientId, r.date(), r.time(), r.reason(), LocalDate.now()));
    }

    @GetMapping("/api/appointments/mine")
    @PreAuthorize("hasRole('PATIENT')")
    public List<FollowUpDto> mine(@AuthenticationPrincipal Jwt jwt) {
        return service.forPatient(currentUser.requirePatientId(jwt)).stream().map(FollowUpController::dto).toList();
    }
}
