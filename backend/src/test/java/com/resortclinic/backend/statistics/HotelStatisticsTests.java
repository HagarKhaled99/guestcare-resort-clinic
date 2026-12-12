package com.resortclinic.backend.statistics;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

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
import com.resortclinic.backend.user.Role;

@SpringBootTest
@AutoConfigureMockMvc
@Import(TestTokens.class)
@Transactional
class HotelStatisticsTests {

    @Autowired private MockMvc mockMvc;
    @Autowired private TestTokens tokens;
    @Autowired private JdbcTemplate jdbc;

    @Test
    void theHotelsSeeTheClinicFiguresWithoutAnyName() throws Exception {
        Long id = jdbc.queryForObject("SELECT id FROM patients WHERE full_name = 'Anna Müller'", Long.class);
        mockMvc.perform(post("/api/encounters").header("Authorization", tokens.doctor())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"patientId\":" + id + ",\"complaint\":\"x\",\"classification\":\"Respiratory\","
                                + "\"diagnosis\":\"secret diagnosis\"}"))
                .andExpect(status().isCreated());

        String body = mockMvc.perform(get("/api/hotel/statistics").param("month", YearMonth.now().toString())
                        .header("Authorization", tokens.hotel()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalCases").value(org.hamcrest.Matchers.greaterThanOrEqualTo(1)))
                .andExpect(jsonPath("$.casesPerDay").isArray())
                .andExpect(jsonPath("$.ownHotel").doesNotExist())
                .andReturn().getResponse().getContentAsString();
        assertThat(body).doesNotContain("Anna").doesNotContain("secret diagnosis");
    }

    /** One calculation for both: the hotel's dashboard shows exactly the doctor's Statistics page numbers. */
    @Test
    void theHotelSeesTheSameStatisticsAsTheClinic() throws Exception {
        String month = YearMonth.now().toString();
        String clinic = mockMvc.perform(get("/api/statistics/monthly").param("month", month)
                        .header("Authorization", tokens.doctor()))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        String hotel = mockMvc.perform(get("/api/hotel/statistics").param("month", month)
                        .header("Authorization", tokens.hotel()))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(hotel).isEqualTo(clinic);
        assertThat(clinic).contains("\"topMedicines\"", "\"casesPerDay\"", "\"byPlaceOfStay\"");
    }

    @Test
    void aReceptionAlsoSeesItsOwnHotel() throws Exception {
        mockMvc.perform(get("/api/hotel/statistics").header("Authorization",
                        tokens.bearer("sunrise", "Sunrise Resort reception", Role.HOTEL)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.ownHotel").value("Sunrise Resort"))
                .andExpect(jsonPath("$.ownHotelCases").isNumber());
    }

    @Test
    void clinicStaffUseTheirOwnStatisticsPage() throws Exception {
        mockMvc.perform(get("/api/hotel/statistics").header("Authorization", tokens.nurse()))
                .andExpect(status().isForbidden());
    }
}
