package com.resortclinic.backend.auth;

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

import com.jayway.jsonpath.JsonPath;
import com.resortclinic.backend.support.TestTokens;

/** Change password, "forgot password" request, reset by the doctor / nurse with a temporary password. */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestTokens.class)
@Transactional
class PasswordTests {

    @Autowired private MockMvc mockMvc;
    @Autowired private TestTokens tokens;

    private ResultActions login(String username, String password, String role) throws Exception {
        return mockMvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"%s\",\"password\":\"%s\",\"role\":\"%s\"}".formatted(username, password, role)));
    }

    private static final String ANNA_PHONE = "+49 15122334455"; // Anna Müller, room SR-214 (V4 / V10)
    private static final LocalDate TODAY = LocalDate.now();

    private ResultActions requestReset(String username) throws Exception {
        return requestReset(username, null, null);
    }

    /** A room guest proves who they are: the phone number given to the hotel and the check-in date. */
    private ResultActions requestReset(String username, String phone, LocalDate checkIn) throws Exception {
        String extra = (phone == null ? "" : ",\"phone\":\"" + phone + "\"")
                + (checkIn == null ? "" : ",\"checkInDate\":\"" + checkIn + "\"");
        return mockMvc.perform(post("/api/auth/password-reset-requests").contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"" + username + "\"" + extra + "}"));
    }

    private static final String HOTEL_REQUESTS = "/api/hotel/password-requests";

    /** Guest requests go to the hotel reception (user decision, Dec 2026) – not to the clinic. */
    private int waitingAtHotel() throws Exception {
        String body = mockMvc.perform(get(HOTEL_REQUESTS).header("Authorization", tokens.hotel()))
                .andReturn().getResponse().getContentAsString();
        return JsonPath.<Integer>read(body, "$.length()");
    }

    private ResultActions changePassword(String token, String current, String next) throws Exception {
        return mockMvc.perform(post("/api/auth/change-password").header("Authorization", token)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"currentPassword\":\"%s\",\"newPassword\":\"%s\"}".formatted(current, next)));
    }

    private Integer firstRequestId(String staffToken) throws Exception {
        return firstRequestId("/api/auth/password-reset-requests", staffToken);
    }

    private Integer firstRequestId(String url, String token) throws Exception {
        String body = mockMvc.perform(get(url).header("Authorization", token))
                .andReturn().getResponse().getContentAsString();
        return JsonPath.read(body, "$[0].id");
    }

    @Test
    void aLoggedInUserChangesTheirPassword() throws Exception {
        changePassword(tokens.nurse(), "1234", "sea-breeze").andExpect(status().isOk());
        login("nurse", "1234", "nurse").andExpect(status().isUnauthorized());
        login("nurse", "sea-breeze", "nurse").andExpect(status().isOk());
    }

    @Test
    void theCurrentPasswordMustBeRight() throws Exception {
        changePassword(tokens.nurse(), "wrong", "sea-breeze").andExpect(status().isBadRequest());
        changePassword(tokens.nurse(), "1234", "12").andExpect(status().isBadRequest());
    }

    @Test
    void changingThePasswordNeedsALogin() throws Exception {
        mockMvc.perform(post("/api/auth/change-password").contentType(MediaType.APPLICATION_JSON)
                .content("{\"currentPassword\":\"1234\",\"newPassword\":\"abcd\"}")).andExpect(status().isUnauthorized());
    }

    @Test
    void anUnknownUsernameGetsTheSameAnswer() throws Exception {
        requestReset("nobody").andExpect(status().isAccepted())
                .andExpect(jsonPath("$.message").value(PasswordController.REQUEST_SENT));
        mockMvc.perform(get("/api/auth/password-reset-requests").header("Authorization", tokens.doctor()))
                .andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void theDoctorResetsTheNurseAndTheNurseMustChooseANewPassword() throws Exception {
        requestReset("nurse").andExpect(status().isAccepted());
        requestReset("nurse").andExpect(status().isAccepted());           // no duplicate

        mockMvc.perform(get("/api/auth/password-reset-requests").header("Authorization", tokens.doctor()))
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].username").value("nurse"));
        // the nurse cannot reset any password, and the hotel does not handle clinic staff
        mockMvc.perform(get("/api/auth/password-reset-requests").header("Authorization", tokens.nurse()))
                .andExpect(status().isForbidden());
        mockMvc.perform(get(HOTEL_REQUESTS).header("Authorization", tokens.hotel()))
                .andExpect(jsonPath("$.length()").value(0));

        Integer id = firstRequestId(tokens.doctor());
        mockMvc.perform(post("/api/auth/password-reset-requests/" + id + "/reset").header("Authorization", tokens.nurse()))
                .andExpect(status().isForbidden());
        mockMvc.perform(post(HOTEL_REQUESTS + "/" + id + "/reset").header("Authorization", tokens.hotel()))
                .andExpect(status().isForbidden());
        String body = mockMvc.perform(post("/api/auth/password-reset-requests/" + id + "/reset")
                        .header("Authorization", tokens.doctor()))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        String temporary = JsonPath.read(body, "$.temporaryPassword");

        login("nurse", "1234", "nurse").andExpect(status().isUnauthorized());
        String loginBody = login("nurse", temporary, "nurse").andExpect(status().isOk())
                .andExpect(jsonPath("$.user.mustChangePassword").value(true))
                .andReturn().getResponse().getContentAsString();
        String token = "Bearer " + JsonPath.read(loginBody, "$.token");
        changePassword(token, temporary, "new-pass").andExpect(jsonPath("$.mustChangePassword").value(false));

        mockMvc.perform(post("/api/auth/password-reset-requests/" + id + "/reset").header("Authorization", tokens.doctor()))
                .andExpect(status().isConflict());
    }

    @Test
    void theHotelReceptionResetsAGuestRoomPasswordAndTheClinicCannot() throws Exception {
        requestReset("SR-214", ANNA_PHONE, TODAY).andExpect(status().isAccepted());
        // the clinic does not see or handle guest accounts
        mockMvc.perform(get("/api/auth/password-reset-requests").header("Authorization", tokens.doctor()))
                .andExpect(jsonPath("$.length()").value(0));
        mockMvc.perform(get("/api/auth/password-reset-requests").header("Authorization", tokens.nurse()))
                .andExpect(status().isForbidden());
        // another hotel's reception does not see it either
        String coralBay = tokens.bearer("coralbay", "Coral Bay Hotel reception", com.resortclinic.backend.user.Role.HOTEL);
        mockMvc.perform(get(HOTEL_REQUESTS).header("Authorization", coralBay)).andExpect(jsonPath("$.length()").value(0));

        String sunrise = tokens.bearer("sunrise", "Sunrise Resort reception", com.resortclinic.backend.user.Role.HOTEL);
        mockMvc.perform(get(HOTEL_REQUESTS).header("Authorization", sunrise))
                .andExpect(jsonPath("$[0].identityChecked").value(true))
                .andExpect(jsonPath("$[0].phone").value(ANNA_PHONE)); // the reception calls the number on record
        Integer id = firstRequestId(HOTEL_REQUESTS, sunrise);
        mockMvc.perform(post("/api/auth/password-reset-requests/" + id + "/reset").header("Authorization", tokens.doctor()))
                .andExpect(status().isForbidden());
        mockMvc.perform(post(HOTEL_REQUESTS + "/" + id + "/reset").header("Authorization", coralBay))
                .andExpect(status().isForbidden());
        String body = mockMvc.perform(post(HOTEL_REQUESTS + "/" + id + "/reset").header("Authorization", sunrise))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.username").value("SR-214"))
                .andReturn().getResponse().getContentAsString();
        login("SR-214", JsonPath.read(body, "$.temporaryPassword"), "patient").andExpect(status().isOk());
    }

    @Test
    void aGuestMayTypeTheirNameOrTheRoomWithoutTheDash() throws Exception {
        requestReset("anna  müller", "0049 151 2233 4455", TODAY).andExpect(status().isAccepted());   // Anna is checked in to SR-214
        mockMvc.perform(get(HOTEL_REQUESTS).header("Authorization", tokens.hotel()))
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].username").value("SR-214"));
        requestReset("sr214", ANNA_PHONE, TODAY).andExpect(status().isAccepted());          // same account: no second request
        mockMvc.perform(get(HOTEL_REQUESTS).header("Authorization", tokens.hotel()))
                .andExpect(jsonPath("$.length()").value(1));
    }

    @Test
    void aGuestSignsInWithTheirNameAndIsSentToThePatientTabFromAStaffTab() throws Exception {
        login("Anna Müller", "1234", "patient").andExpect(status().isOk())
                .andExpect(jsonPath("$.user.username").value("sr-214"));
        login("sr214", "1234", "patient").andExpect(status().isOk());
        login("Anna Müller", "1234", "doctor").andExpect(status().isUnauthorized())
                .andExpect(status().reason(org.hamcrest.Matchers.containsString("Patient tab and sign in with room SR-214")));
    }

    @Test
    void anEmptyRoomCannotAskForAReset() throws Exception {
        requestReset("CB-108").andExpect(status().isAccepted());
        mockMvc.perform(get("/api/auth/password-reset-requests").header("Authorization", tokens.doctor()))
                .andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void aGuestWithTheWrongPhoneNumberIsToldSoAndNoRequestIsMade() throws Exception {
        requestReset("SR-214").andExpect(status().isBadRequest());                          // nothing
        requestReset("SR-214", "+49 1709999999", TODAY).andExpect(status().isBadRequest());  // someone else's phone
        requestReset("SR-214", ANNA_PHONE, null).andExpect(status().isBadRequest());         // no check-in date
        org.junit.jupiter.api.Assertions.assertEquals(0, waitingAtHotel());
    }

    @Test
    void theCheckInDateIsCheckedAndARequestClosesWhenTheGuestLeaves() throws Exception {
        mockMvc.perform(post("/api/hotel/check-in").header("Authorization", tokens.hotel()).contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"roomId":"DR-777","arrivalDate":"%s","departureDate":"%s","password":"sunny",
                                 "guest":{"fullName":"Lea Wagner","dateOfBirth":"1990-04-12","sex":"FEMALE","nationality":"Austrian","phone":"+43 6641234567"}}"""
                                .formatted(TODAY, TODAY.plusDays(5))))
                .andExpect(status().isOk());
        requestReset("DR-777", "+43 6641234567", TODAY.minusDays(6)).andExpect(status().isBadRequest()); // wrong check-in day
        requestReset("DR-777", "+43 6641234567", null).andExpect(status().isBadRequest());               // no check-in day
        org.junit.jupiter.api.Assertions.assertEquals(0, waitingAtHotel());

        requestReset("DR-777", "06641234567", TODAY).andExpect(status().isAccepted()); // written the local way
        org.junit.jupiter.api.Assertions.assertEquals(1, waitingAtHotel());

        // Lea leaves before the nurse handles it: the request is closed, the next guest's room is safe
        mockMvc.perform(post("/api/hotel/rooms/DR-777/check-out").header("Authorization", tokens.hotel()))
                .andExpect(status().isOk());
        org.junit.jupiter.api.Assertions.assertEquals(0, waitingAtHotel());
    }

    @Test
    void thePhoneNumberIsComparedByItsDigits() {
        org.junit.jupiter.api.Assertions.assertTrue(PasswordController.samePhone("+49 15122334455", "0049-151-2233-4455"));
        org.junit.jupiter.api.Assertions.assertTrue(PasswordController.samePhone("+49 15122334455", "0151 22334455"));
        org.junit.jupiter.api.Assertions.assertFalse(PasswordController.samePhone("+49 15122334455", "+49 15122334466"));
        org.junit.jupiter.api.Assertions.assertFalse(PasswordController.samePhone(null, null));
        org.junit.jupiter.api.Assertions.assertFalse(PasswordController.samePhone("", "123"));
    }

    @Test
    void theHotelMustGiveTheGuestsPhoneNumber() throws Exception {
        mockMvc.perform(post("/api/hotel/check-in").header("Authorization", tokens.hotel()).contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"roomId":"DR-778","arrivalDate":"%s","departureDate":"%s",
                                 "guest":{"fullName":"Max Weber","dateOfBirth":"1980-02-02","sex":"MALE","nationality":"German"}}"""
                                .formatted(TODAY, TODAY.plusDays(2))))
                .andExpect(status().isBadRequest());
    }
}
