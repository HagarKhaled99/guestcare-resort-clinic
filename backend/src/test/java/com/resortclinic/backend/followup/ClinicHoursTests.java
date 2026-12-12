package com.resortclinic.backend.followup;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.resortclinic.backend.support.TestTokens;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

/** Working hours in two periods (clinical feedback, Dec 2026): configurable by the doctor, visible to everyone. */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestTokens.class)
@Transactional
class ClinicHoursTests {

    @Autowired private MockMvc mockMvc;
    @Autowired private TestTokens tokens;

    private static final String HOURS = "{\"doctorName\":\"Dr. Mena\",\"doctorPhone\":\"+20 1000000001\",\"morningStart\":\"%s\","
            + "\"morningEnd\":\"%s\",\"eveningStart\":%s,\"eveningEnd\":%s}";

    @Test
    void everyoneSeesTheHoursAndTheDoctorsPhoneWithoutLogin() throws Exception {
        mockMvc.perform(get("/api/clinic/settings"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.doctorPhone").value("+20 1000000001"))
                .andExpect(jsonPath("$.slots[0]").value("09:00"))
                .andExpect(jsonPath("$.slots[3]").value("10:30"))
                .andExpect(jsonPath("$.slots[4]").value("18:00"))
                .andExpect(jsonPath("$.slots.length()").value(8)); // 2 h + 2 h, every 30 minutes
    }

    @Test
    void onlyTheDoctorChangesTheHoursAndWrongHoursAreRefused() throws Exception {
        String evening = HOURS.formatted("08:00", "10:00", "\"17:00\"", "\"19:30\"");
        mockMvc.perform(put("/api/clinic/settings").header("Authorization", tokens.nurse())
                .contentType(MediaType.APPLICATION_JSON).content(evening)).andExpect(status().isForbidden());
        String result = mockMvc.perform(put("/api/clinic/settings").header("Authorization", tokens.doctor())
                        .contentType(MediaType.APPLICATION_JSON).content(evening))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(result).contains("\"08:00\"", "\"19:00\"").doesNotContain("\"19:30\",\"");
        // overlapping periods, a quarter hour, one period only
        mockMvc.perform(put("/api/clinic/settings").header("Authorization", tokens.doctor()).contentType(MediaType.APPLICATION_JSON)
                .content(HOURS.formatted("08:00", "12:00", "\"11:00\"", "\"13:00\""))).andExpect(status().isBadRequest());
        mockMvc.perform(put("/api/clinic/settings").header("Authorization", tokens.doctor()).contentType(MediaType.APPLICATION_JSON)
                .content(HOURS.formatted("08:15", "10:00", "null", "null"))).andExpect(status().isBadRequest());
        mockMvc.perform(put("/api/clinic/settings").header("Authorization", tokens.doctor()).contentType(MediaType.APPLICATION_JSON)
                .content(HOURS.formatted("09:00", "13:00", "null", "null")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.slots.length()").value(8));
    }
}
