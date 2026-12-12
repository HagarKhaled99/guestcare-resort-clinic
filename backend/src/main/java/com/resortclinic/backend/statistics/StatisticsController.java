package com.resortclinic.backend.statistics;

import java.time.YearMonth;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.resortclinic.backend.statistics.StatisticsService.Report;

/**
 * GET /api/statistics/monthly?month=2026-11   (doctor only)
 * The clinic's monthly report – the same calculation as the hotels' dashboard (StatisticsService).
 */
@RestController
public class StatisticsController {

    private final StatisticsService statistics;

    public StatisticsController(StatisticsService statistics) {
        this.statistics = statistics;
    }

    @GetMapping("/api/statistics/monthly")
    @PreAuthorize("hasRole('DOCTOR')")
    public Report monthly(@RequestParam(required = false) String month) {
        return statistics.report(month == null ? YearMonth.now() : YearMonth.parse(month), null);
    }
}
