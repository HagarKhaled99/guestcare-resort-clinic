package com.resortclinic.backend.stay;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.annotation.Transactional;

import com.resortclinic.backend.auth.RoomCheckOutJob;
import com.resortclinic.backend.support.TestTokens;
import com.resortclinic.backend.user.Role;

/** guest_stays: every stay is kept – check-out closes it, it is never deleted, and a returning guest has two. */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestTokens.class)
@Transactional
class StayTests {

    private static final LocalDate TODAY = LocalDate.now();
    private static final String LEA = """
            {"fullName":"Lea Wagner","dateOfBirth":"1990-04-12","sex":"FEMALE","nationality":"Austrian","phone":"+43 6641234567"}""";

    @Autowired private MockMvc mockMvc;
    @Autowired private TestTokens tokens;
    @Autowired private RoomCheckOutJob job;

    private ResultActions checkIn(String room, LocalDate until) throws Exception {
        return mockMvc.perform(post("/api/hotel/check-in").header("Authorization", tokens.hotel()).contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {"roomId":"%s","arrivalDate":"%s","departureDate":"%s","password":"sunny","guest":%s}"""
                        .formatted(room, TODAY, until, LEA)));
    }

    private ResultActions stays(String query) throws Exception {
        return mockMvc.perform(get("/api/stays" + query).header("Authorization", tokens.nurse()));
    }

    @Test
    void checkInOpensAStayAndCheckOutKeepsItAsACheckedOutGuest() throws Exception {
        checkIn("DR-501", TODAY.plusDays(5)).andExpect(status().isOk());
        stays("?status=current").andExpect(jsonPath("$[?(@.room == 'DR-501')].guestName").value("Lea Wagner"))
                .andExpect(jsonPath("$[?(@.room == 'DR-501')].hotel").value("Desert Rose Hotel"));

        mockMvc.perform(post("/api/hotel/rooms/DR-501/departure").header("Authorization", tokens.hotel())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"departureDate\":\"%s\"}".formatted(TODAY.plusDays(7))))
                .andExpect(status().isOk());
        stays("?status=current").andExpect(jsonPath("$[?(@.room == 'DR-501')].plannedDeparture").value(TODAY.plusDays(7).toString()));

        // Lea leaves 7 days early: the stay is closed as EARLY, the patient record and the stay stay in the database
        mockMvc.perform(post("/api/hotel/rooms/DR-501/check-out").header("Authorization", tokens.hotel())).andExpect(status().isOk());
        stays("?status=current").andExpect(jsonPath("$[?(@.room == 'DR-501')]").isEmpty());
        stays("?status=checked-out").andExpect(jsonPath("$[0].room").value("DR-501"))
                .andExpect(jsonPath("$[0].guestName").value("Lea Wagner"))
                .andExpect(jsonPath("$[0].checkOutType").value("EARLY"))
                .andExpect(jsonPath("$[0].checkedOutAt").isNotEmpty());
    }

    @Test
    void aReturningGuestIsTheSamePatientWithASecondStay() throws Exception {
        checkIn("DR-501", TODAY.plusDays(2)).andExpect(status().isOk());
        mockMvc.perform(post("/api/hotel/rooms/DR-501/check-out").header("Authorization", tokens.hotel())).andExpect(status().isOk());
        String body = checkIn("CB-230", TODAY.plusDays(3)).andExpect(status().isOk())
                .andExpect(jsonPath("$.newPatientRecord").value(false))
                .andReturn().getResponse().getContentAsString();
        Integer patientId = com.jayway.jsonpath.JsonPath.read(body, "$.patientId");
        stays("?patientId=" + patientId).andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[?(@.room == 'DR-501')].checkedOutAt").isNotEmpty())
                .andExpect(jsonPath("$[?(@.room == 'CB-230')].checkedOutAt").value(org.hamcrest.Matchers.contains((Object) null)));
    }

    @Test
    void theNightJobClosesTheStayAsAutomatic() throws Exception {
        checkIn("DR-501", TODAY).andExpect(status().isOk());
        job.checkOutExpired(TODAY.plusDays(1));
        stays("?status=checked-out").andExpect(jsonPath("$[0].room").value("DR-501"))
                .andExpect(jsonPath("$[0].checkOutType").value("AUTOMATIC"));
    }

    @Test
    void onlyStaffAndTheHotelSeeTheStays() throws Exception {
        mockMvc.perform(get("/api/stays").header("Authorization", tokens.doctor())).andExpect(status().isOk());
        mockMvc.perform(get("/api/stays").header("Authorization", tokens.hotel())).andExpect(status().isOk());
        mockMvc.perform(get("/api/stays").header("Authorization", tokens.bearer("sr-214", "Anna Müller", Role.PATIENT)))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/stays")).andExpect(status().isUnauthorized());
    }
}
