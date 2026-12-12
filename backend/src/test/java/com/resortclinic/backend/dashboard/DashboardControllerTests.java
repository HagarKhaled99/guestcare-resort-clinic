package com.resortclinic.backend.dashboard;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;
import java.time.LocalTime;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import com.resortclinic.backend.followup.FollowUpService;
import com.resortclinic.backend.support.TestTokens;
import com.resortclinic.backend.user.Role;

@SpringBootTest
@AutoConfigureMockMvc
@Import(TestTokens.class)
@Transactional
class DashboardControllerTests {

    @Autowired private MockMvc mockMvc;
    @Autowired private TestTokens tokens;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private FollowUpService followUps;

    @Test
    void overdueFollowUpsAndPendingRequestsAreCounted() throws Exception {
        Long anna = jdbc.queryForObject("SELECT id FROM patients WHERE full_name = 'Anna Müller'", Long.class);
        long overdueBefore = jdbc.queryForObject(
                "SELECT COUNT(*) FROM follow_ups WHERE status = 'UPCOMING' AND appointment_date < CURRENT_DATE", Long.class);
        long requestsBefore = jdbc.queryForObject(
                "SELECT COUNT(*) FROM follow_ups WHERE status = 'REQUESTED'", Long.class);

        followUps.createByStaff(anna, LocalDate.now().minusDays(3), LocalTime.of(18, 0), "Missed check");
        followUps.book(anna, LocalDate.now().plusDays(9), LocalTime.of(10, 0), "Booking", LocalDate.now());

        mockMvc.perform(get("/api/dashboard").header("Authorization", tokens.nurse()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.overdueFollowUps").value(overdueBefore + 1))
                .andExpect(jsonPath("$.pendingAppointmentRequests").value(requestsBefore + 1))
                .andExpect(jsonPath("$.medicationAlerts.lowStock").isNumber());
    }

    @Test
    void patientsDoNotSeeTheStaffDashboard() throws Exception {
        mockMvc.perform(get("/api/dashboard").header("Authorization", tokens.bearer("patient", "Anna", Role.PATIENT)))
                .andExpect(status().isForbidden());
    }
}
