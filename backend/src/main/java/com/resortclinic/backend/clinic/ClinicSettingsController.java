package com.resortclinic.backend.clinic;

import java.time.LocalTime;
import java.util.List;

import com.resortclinic.backend.clinic.ClinicSettingsService.ClinicSettings;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/**
 * GET /api/clinic/settings  – everyone, also without login (the emergency page on the login screen needs the
 *                             doctor's phone; patients see the opening hours)
 * PUT /api/clinic/settings  – the doctor changes the working hours / phone
 */
@RestController
public class ClinicSettingsController {

    /** The settings + the bookable times, e.g. ["09:00","09:30",…]. */
    public record SettingsDto(String doctorName, String doctorPhone, LocalTime morningStart, LocalTime morningEnd,
                              LocalTime eveningStart, LocalTime eveningEnd, List<String> slots) {
    }

    private final ClinicSettingsService settings;

    public ClinicSettingsController(ClinicSettingsService settings) {
        this.settings = settings;
    }

    @GetMapping("/api/clinic/settings")
    public SettingsDto get() {
        return dto(settings.get());
    }

    @PutMapping("/api/clinic/settings")
    @PreAuthorize("hasRole('DOCTOR')")
    public SettingsDto update(@RequestBody ClinicSettings request) {
        return dto(settings.update(request));
    }

    private SettingsDto dto(ClinicSettings s) {
        return new SettingsDto(s.doctorName(), s.doctorPhone(), s.morningStart(), s.morningEnd(), s.eveningStart(),
                s.eveningEnd(), settings.slots().stream().map(t -> t.toString().substring(0, 5)).toList());
    }
}
