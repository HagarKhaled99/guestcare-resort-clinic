package com.resortclinic.backend.statistics;

import java.time.YearMonth;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.resortclinic.backend.hotel.Hotels;
import com.resortclinic.backend.statistics.StatisticsService.Report;
import com.resortclinic.backend.user.CurrentUserService;

/**
 * GET /api/hotel/statistics?month=2026-12   (hotel accounts only)
 *
 * The clinic's statistics for the hotels' dashboard – exactly the same report as the doctor's Statistics page
 * (StatisticsService), so both always show the same numbers. Only counts and percentages: no names, rooms or a
 * single guest's diagnosis, so no guest can be recognised. A reception (hotel code SR/CB/DR) also gets the figures
 * of its own hotel's guests; the central system (no code) gets the clinic-wide figures only.
 */
@RestController
public class HotelStatisticsController {

    private final StatisticsService statistics;
    private final CurrentUserService currentUser;

    public HotelStatisticsController(StatisticsService statistics, CurrentUserService currentUser) {
        this.statistics = statistics;
        this.currentUser = currentUser;
    }

    @GetMapping("/api/hotel/statistics")
    @PreAuthorize("hasRole('HOTEL')")
    public Report statistics(@AuthenticationPrincipal Jwt jwt, @RequestParam(required = false) String month) {
        String code = currentUser.require(jwt).getHotelCode();
        String ownHotel = code == null ? null : Hotels.NAMES.get(code);
        return statistics.report(month == null ? YearMonth.now() : YearMonth.parse(month), ownHotel);
    }
}
