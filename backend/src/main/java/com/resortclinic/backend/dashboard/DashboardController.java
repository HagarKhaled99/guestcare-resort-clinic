package com.resortclinic.backend.dashboard;

import java.sql.Date;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import com.resortclinic.backend.medication.MedicationDtos.AlertDto;
import com.resortclinic.backend.medication.MedicationService;

/**
 * GET /api/dashboard   (doctor + nurse)
 * One call with everything that needs attention now. All numbers come from the real tables
 * (the same data as the other pages), never from a separate copy.
 */
@RestController
public class DashboardController {

    public record MedicationAlertCounts(long expired, long expiringSoon, long lowStock) {
    }

    public record Summary(LocalDate today, long todaysEncounters, long followUpsToday, long overdueFollowUps,
                          long pendingAppointmentRequests, long activeEmergencies,
                          MedicationAlertCounts medicationAlerts, List<AlertDto> medicationAlertList) {
    }

    private final JdbcTemplate jdbc;
    private final MedicationService medications;

    public DashboardController(JdbcTemplate jdbc, MedicationService medications) {
        this.jdbc = jdbc;
        this.medications = medications;
    }

    @GetMapping("/api/dashboard")
    @PreAuthorize("hasAnyRole('DOCTOR','NURSE')")
    public Summary summary() {
        LocalDate today = LocalDate.now();
        Date day = Date.valueOf(today);
        Date tomorrow = Date.valueOf(today.plusDays(1));

        long encounters = count("SELECT COUNT(*) FROM encounters WHERE visit_datetime >= ? AND visit_datetime < ?",
                day, tomorrow);
        long followUpsToday = count("SELECT COUNT(*) FROM follow_ups WHERE status = 'UPCOMING' AND appointment_date = ?",
                day);
        // Overdue = date has passed and status is still UPCOMING (calculated, not stored)
        long overdue = count("SELECT COUNT(*) FROM follow_ups WHERE status = 'UPCOMING' AND appointment_date < ?", day);
        long requests = count("SELECT COUNT(*) FROM follow_ups WHERE status = 'REQUESTED'");
        // the doctor's active cases: every report goes straight to him (no nurse triage) and is not completed yet
        long emergencies = count("SELECT COUNT(*) FROM emergency_alerts WHERE status IN ('PENDING_REVIEW', 'SENT', 'ACKNOWLEDGED', 'ON_THE_WAY')");

        List<AlertDto> alerts = medications.alerts(today);
        Map<String, Long> byStatus = alerts.stream().collect(Collectors.groupingBy(AlertDto::status, Collectors.counting()));
        MedicationAlertCounts counts = new MedicationAlertCounts(byStatus.getOrDefault("Expired", 0L),
                byStatus.getOrDefault("Expiring Soon", 0L), byStatus.getOrDefault("Low Stock", 0L));

        return new Summary(today, encounters, followUpsToday, overdue, requests, emergencies, counts, alerts);
    }

    private long count(String sql, Object... args) {
        Long n = jdbc.queryForObject(sql, Long.class, args);
        return n == null ? 0 : n;
    }
}
