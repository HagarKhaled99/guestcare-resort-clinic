package com.resortclinic.backend.intake;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.Map;
import java.util.TreeMap;

import org.junit.jupiter.api.BeforeEach;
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
class IntakeFormControllerTests {

    @Autowired private MockMvc mockMvc;
    @Autowired private TestTokens tokens;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private com.resortclinic.backend.user.UserRepository users;

    private Long ivan;

    @BeforeEach
    void ids() {
        ivan = jdbc.queryForObject("SELECT id FROM patients WHERE full_name = 'Ivan Petrov'", Long.class);
    }

    /** All 31 answered "NO", then the given overrides, as JSON. */
    private String body(String sex, Map<Integer, String> overrides, int skipQuestion) {
        Map<Integer, String> answers = new TreeMap<>();
        for (int q = 1; q <= 31; q++) {
            if (q != skipQuestion) answers.put(q, "{\"answer\":\"NO\"}");
        }
        answers.putAll(overrides);
        StringBuilder json = new StringBuilder();
        answers.forEach((q, a) -> json.append(json.isEmpty() ? "" : ",").append('"').append(q).append("\":").append(a));
        return "{\"language\":\"ru\",\"sex\":\"" + sex + "\",\"signedDate\":\"2026-11-30\",\"answers\":{" + json + "}}";
    }

    @Test
    void completeFormIsSavedAndUpdatesThePatientRecord() throws Exception {
        mockMvc.perform(post("/api/patients/" + ivan + "/intake-forms").header("Authorization", tokens.nurse())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body("MALE", Map.of(
                                15, "{\"answer\":\"YES\"}",
                                21, "{\"answer\":\"YES\"}",
                                20, "{\"answer\":\"YES\"}",
                                5, "{\"answer\":\"YES\"}"), 0)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.allergies").value("Penicillin / antibiotics"))
                .andExpect(jsonPath("$.chronicDiseases").value("High blood pressure"))
                .andExpect(jsonPath("$.suggestedClassification").value("Gastrointestinal"))
                .andExpect(jsonPath("$.warnings[1]").value("Takes blood thinners – bleeding risk."));

        mockMvc.perform(get("/api/patients/" + ivan).header("Authorization", tokens.doctor()))
                .andExpect(jsonPath("$.allergies").value("Penicillin / antibiotics"))
                .andExpect(jsonPath("$.currentMedicines").value("Takes blood thinners"));
    }

    @Test
    void everyQuestionIsMandatory() throws Exception {
        mockMvc.perform(post("/api/patients/" + ivan + "/intake-forms").header("Authorization", tokens.nurse())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body("MALE", Map.of(), 7)))
                .andExpect(status().isBadRequest())
                .andExpect(status().reason(org.hamcrest.Matchers.containsString("Question 7 needs Yes or No")));
    }

    @Test
    void specifyIsRequiredWhenYesIsChosen() throws Exception {
        mockMvc.perform(post("/api/patients/" + ivan + "/intake-forms").header("Authorization", tokens.nurse())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body("MALE", Map.of(17, "{\"answer\":\"YES\",\"details\":\"\"}"), 0)))
                .andExpect(status().isBadRequest())
                .andExpect(status().reason(org.hamcrest.Matchers.containsString("Question 17: please specify")));
    }

    @Test
    void womenOnlyQuestionsAreRequiredForWomen() throws Exception {
        mockMvc.perform(post("/api/patients/" + ivan + "/intake-forms").header("Authorization", tokens.nurse())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body("FEMALE", Map.of(), 29)))
                .andExpect(status().isBadRequest());
        // a man may leave 29 and 30 empty
        mockMvc.perform(post("/api/patients/" + ivan + "/intake-forms").header("Authorization", tokens.nurse())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body("MALE", Map.of(), 29)))
                .andExpect(status().isCreated());
    }

    @Test
    void savedFormsCanBeListed() throws Exception {
        mockMvc.perform(post("/api/patients/" + ivan + "/intake-forms").header("Authorization", tokens.nurse())
                        .contentType(MediaType.APPLICATION_JSON).content(body("MALE", Map.of(), 0)))
                .andExpect(status().isCreated());
        mockMvc.perform(get("/api/patients/" + ivan + "/intake-forms").header("Authorization", tokens.doctor()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].language").value("ru"))
                .andExpect(jsonPath("$[0].answers.31.answer").value("NO"));
    }

    @Test
    void thePatientFillsTheFormInTheAppAndTheClinicReviewsItBeforeTheRecordChanges() throws Exception {
        users.save(com.resortclinic.backend.user.User.patientAccount("Ivan Petrov", "test-ivan-intake", "-", ivan));
        String patient = tokens.bearer("test-ivan-intake", "Ivan Petrov", com.resortclinic.backend.user.Role.PATIENT);
        String before = jdbc.queryForObject("SELECT COALESCE(allergies, '') FROM patients WHERE id = ?", String.class, ivan);
        String own = body("MALE", Map.of(15, "{\"answer\":\"YES\"}"), 0).replace(",\"signedDate\":\"2026-11-30\"", "");

        mockMvc.perform(post("/api/patients/me/intake-forms").header("Authorization", tokens.nurse())
                .contentType(MediaType.APPLICATION_JSON).content(own)).andExpect(status().isForbidden());
        Integer id = com.jayway.jsonpath.JsonPath.read(mockMvc.perform(post("/api/patients/me/intake-forms").header("Authorization", patient)
                        .contentType(MediaType.APPLICATION_JSON).content(own))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.submittedByPatient").value(true))
                .andExpect(jsonPath("$.verified").value(false))
                .andReturn().getResponse().getContentAsString(), "$.id");
        // not in the record yet: the clinic reviews it first
        org.assertj.core.api.Assertions.assertThat(
                jdbc.queryForObject("SELECT COALESCE(allergies, '') FROM patients WHERE id = ?", String.class, ivan)).isEqualTo(before);

        mockMvc.perform(get("/api/intake-forms/to-review").header("Authorization", tokens.nurse()))
                .andExpect(jsonPath("$[?(@.id == " + id + ")]").isNotEmpty());
        mockMvc.perform(patch("/api/intake-forms/" + id + "/verify").header("Authorization", tokens.nurse()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.verified").value(true));
        mockMvc.perform(get("/api/patients/" + ivan).header("Authorization", tokens.doctor()))
                .andExpect(jsonPath("$.allergies").value("Penicillin / antibiotics"));
        mockMvc.perform(patch("/api/intake-forms/" + id + "/verify").header("Authorization", tokens.nurse()))
                .andExpect(status().isConflict());
    }
}
