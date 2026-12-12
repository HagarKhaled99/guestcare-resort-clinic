package com.resortclinic.backend.patient;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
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
import org.springframework.transaction.annotation.Transactional;

import com.jayway.jsonpath.JsonPath;
import com.resortclinic.backend.support.TestTokens;
import com.resortclinic.backend.user.Role;

@SpringBootTest
@AutoConfigureMockMvc
@Import(TestTokens.class)
@Transactional
class PatientControllerTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private TestTokens tokens;

    private String patientJson(String name, String dob, String phone) {
        return """
                {"fullName":"%s","dateOfBirth":"%s","sex":"female","nationality":"Polish",
                 "phone":"%s","patientType":"guest","placeOfStay":"Sunrise Resort","room":"118",
                 "allergies":"Penicillin"}
                """.formatted(name, dob, phone);
    }

    @Test
    void nurseRegistersAPatientAndAgeIsCalculatedFromDateOfBirth() throws Exception {
        LocalDate dob = LocalDate.now().minusYears(30).minusDays(1);
        mockMvc.perform(post("/api/patients").header("Authorization", tokens.nurse())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(patientJson("Ola Nowak", dob.toString(), "+48 501234567")))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").isNumber())
                .andExpect(jsonPath("$.age").value(30))
                .andExpect(jsonPath("$.patientType").value("GUEST"));
    }

    @Test
    void stayDatesAndLanguageAreSavedAndADepartureBeforeTheArrivalIsRejected() throws Exception {
        String stay = """
                {"fullName":"Marta Kowalska","dateOfBirth":"1988-04-02","sex":"FEMALE","nationality":"Polish",
                 "patientType":"GUEST","placeOfStay":"Coral Bay Hotel","room":"220","language":"pl",
                 "arrivalDate":"2026-12-01","departureDate":"%s"}
                """;
        mockMvc.perform(post("/api/patients").header("Authorization", tokens.nurse())
                        .contentType(MediaType.APPLICATION_JSON).content(stay.formatted("2026-12-08")))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.language").value("pl"))
                .andExpect(jsonPath("$.arrivalDate").value("2026-12-01"))
                .andExpect(jsonPath("$.departureDate").value("2026-12-08"));

        mockMvc.perform(post("/api/patients").header("Authorization", tokens.nurse())
                        .contentType(MediaType.APPLICATION_JSON).content(stay.formatted("2026-11-28")))
                .andExpect(status().isBadRequest());
    }

    @Test
    void dateOfBirthInTheFutureIsRejected() throws Exception {
        mockMvc.perform(post("/api/patients").header("Authorization", tokens.nurse())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(patientJson("Future Baby", LocalDate.now().plusDays(3).toString(), "+48 501234567")))
                .andExpect(status().isBadRequest());
    }

    @Test
    void phoneWithoutCountryCodeIsRejected() throws Exception {
        mockMvc.perform(post("/api/patients").header("Authorization", tokens.nurse())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(patientJson("Ola Nowak", "1990-01-01", "501234567")))
                .andExpect(status().isBadRequest());
    }

    @Test
    void searchFindsPatientsByNameRoomOrNationality() throws Exception {
        mockMvc.perform(get("/api/patients").param("q", "german").header("Authorization", tokens.doctor()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].fullName").value("Anna Müller"));
        mockMvc.perform(get("/api/patients").param("q", "108").header("Authorization", tokens.doctor()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].fullName").value("Ivan Petrov"));
    }

    @Test
    void editingAPatientKeepsTheId() throws Exception {
        String created = mockMvc.perform(post("/api/patients").header("Authorization", tokens.nurse())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(patientJson("Ola Nowak", "1990-01-01", "+48 501234567")))
                .andReturn().getResponse().getContentAsString();
        Integer id = JsonPath.read(created, "$.id");

        mockMvc.perform(put("/api/patients/" + id).header("Authorization", tokens.nurse())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(patientJson("Ola Nowak-Kowalska", "1990-01-01", "+48 501234567")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(id))
                .andExpect(jsonPath("$.fullName").value("Ola Nowak-Kowalska"));
    }

    @Test
    void unknownPatientGives404() throws Exception {
        mockMvc.perform(get("/api/patients/999999").header("Authorization", tokens.doctor()))
                .andExpect(status().isNotFound());
    }

    @Test
    void patientsCannotListOtherPatients() throws Exception {
        mockMvc.perform(get("/api/patients").header("Authorization", tokens.bearer("x", "X", Role.PATIENT)))
                .andExpect(status().isForbidden());
    }

    @Test
    void withoutTokenIsUnauthorized() throws Exception {
        mockMvc.perform(get("/api/patients"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void aPersonStayingNearbyIsRegisteredWithoutARoom() throws Exception {
        String nearby = """
                {"fullName":"Karim Saleh","dateOfBirth":"1985-03-02","sex":"MALE",
                 "nationality":"Egyptian","patientType":"NON_GUEST","placeOfStay":"Blue Lagoon Apartments",
                 "address":"El Kawther, Hurghada"}
                """;
        mockMvc.perform(post("/api/patients").header("Authorization", tokens.nurse())
                        .contentType(MediaType.APPLICATION_JSON).content(nearby))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.patientType").value("NON_GUEST"))
                .andExpect(jsonPath("$.room").doesNotExist())
                .andExpect(jsonPath("$.sex").value("MALE"));
    }
}
