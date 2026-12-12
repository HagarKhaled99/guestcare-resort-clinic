package com.resortclinic.backend.statistics;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.math.BigDecimal;
import java.time.YearMonth;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import com.resortclinic.backend.support.TestTokens;

@SpringBootTest
@AutoConfigureMockMvc
@Import(TestTokens.class)
@Transactional
class StatisticsControllerTests {

    @Autowired private MockMvc mockMvc;
    @Autowired private TestTokens tokens;
    @Autowired private JdbcTemplate jdbc;

    private void encounter(String patient, String classification) throws Exception {
        Long id = jdbc.queryForObject("SELECT id FROM patients WHERE full_name = ?", Long.class, patient);
        mockMvc.perform(post("/api/encounters").header("Authorization", tokens.doctor())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"patientId\":" + id + ",\"complaint\":\"x\",\"classification\":\""
                                + classification + "\",\"diagnosis\":\"y\"}"))
                .andExpect(status().isCreated());
    }

    @Test
    void percentageIsRoundedToOneDecimal() {
        assertThat(StatisticsService.percent(1, 3)).isEqualTo(new BigDecimal("33.3"));
        assertThat(StatisticsService.percent(2, 3)).isEqualTo(new BigDecimal("66.7"));
        assertThat(StatisticsService.percent(0, 0)).isEqualTo(new BigDecimal("0.0"));
    }

    @Test
    void monthlyReportIsCalculatedFromTheSavedEncounters() throws Exception {
        long before = jdbc.queryForObject("SELECT COUNT(*) FROM encounters", Long.class);
        encounter("Anna Müller", "Respiratory");
        encounter("Anna Müller", "Respiratory");
        encounter("Sara Hassan", "Heat-related");

        String month = YearMonth.now().toString();
        mockMvc.perform(get("/api/statistics/monthly").param("month", month).header("Authorization", tokens.doctor()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalCases").value(before + 3))
                .andExpect(jsonPath("$.title").value(org.hamcrest.Matchers.endsWith("Clinic Report")))
                .andExpect(jsonPath("$.byPatientType[?(@.label == 'STAFF')].count").value(1));
    }

    @Test
    void onlyTheDoctorSeesStatistics() throws Exception {
        mockMvc.perform(get("/api/statistics/monthly").header("Authorization", tokens.nurse()))
                .andExpect(status().isForbidden());
    }
}
