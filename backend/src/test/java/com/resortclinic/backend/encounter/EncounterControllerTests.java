package com.resortclinic.backend.encounter;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;
import java.time.LocalTime;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import com.resortclinic.backend.followup.FollowUp;
import com.resortclinic.backend.followup.FollowUpService;
import com.resortclinic.backend.medication.MedicationService;
import com.resortclinic.backend.support.TestTokens;

@SpringBootTest
@AutoConfigureMockMvc
@Import(TestTokens.class)
@Transactional
class EncounterControllerTests {

    @Autowired private MockMvc mockMvc;
    @Autowired private TestTokens tokens;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private MedicationService medications;
    @Autowired private FollowUpService followUps;

    private Long anna;          // allergic to penicillin
    private Long paracetamol;
    private Long amoxicillin;

    @BeforeEach
    void ids() {
        anna = jdbc.queryForObject("SELECT id FROM patients WHERE full_name = 'Anna Müller'", Long.class);
        paracetamol = jdbc.queryForObject("SELECT id FROM medications WHERE name = 'Paracetamol 500mg'", Long.class);
        amoxicillin = jdbc.queryForObject("SELECT id FROM medications WHERE name = 'Amoxicillin 500mg'", Long.class);
    }

    private String encounterJson(String extra) {
        return """
                {"patientId":%d,"complaint":"Fever, Sore throat","classification":"Respiratory",
                 "diagnosis":"Pharyngitis","diagnosisStatus":"PROVISIONAL",
                 "vitalSigns":{"temperature":38.6,"spo2":97,"pulse":92}%s}
                """.formatted(anna, extra);
    }

    @Test
    void savingAPrescriptionDecreasesTheStock() throws Exception {
        int before = medications.get(paracetamol).totalQuantity();

        mockMvc.perform(post("/api/encounters").header("Authorization", tokens.doctor())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(encounterJson(", \"prescriptions\":[{\"medicationId\":" + paracetamol
                                + ",\"quantity\":10,\"dose\":\"500 mg\",\"frequency\":\"3x daily\",\"durationDays\":3}]")))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.prescriptions[0].medicationName").value("Paracetamol 500mg"))
                .andExpect(jsonPath("$.vitalSignWarnings[0]").value("Fever"));

        assertThat(medications.get(paracetamol).totalQuantity()).isEqualTo(before - 10);
    }

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)   // let the service use its own transaction
    void notEnoughStockBlocksTheWholeEncounter() throws Exception {
        long encountersBefore = jdbc.queryForObject("SELECT COUNT(*) FROM encounters", Long.class);
        mockMvc.perform(post("/api/encounters").header("Authorization", tokens.doctor())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(encounterJson(", \"prescriptions\":[{\"medicationId\":" + paracetamol + ",\"quantity\":99999}]")))
                .andExpect(status().isConflict());
        // the transaction was rolled back: no encounter row was kept
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM encounters", Long.class)).isEqualTo(encountersBefore);
    }

    @Test
    void doctorIsWarnedWhenPrescribingAMedicineThePatientIsAllergicTo() throws Exception {
        mockMvc.perform(post("/api/encounters").header("Authorization", tokens.doctor())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(encounterJson(", \"prescriptions\":[{\"medicationId\":" + amoxicillin + ",\"quantity\":2}]")))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.warnings[0]").value(org.hamcrest.Matchers.containsString("penicillin")));
    }

    @Test
    void followUpFromTheEncounterGoesIntoTheSharedList() throws Exception {
        LocalDate day = LocalDate.now().plusDays(50);
        mockMvc.perform(post("/api/encounters").header("Authorization", tokens.doctor())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(encounterJson(", \"followUp\":{\"date\":\"" + day + "\",\"time\":\"10:30\",\"reason\":\"Re-check throat\"}")))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.plannedFollowUpId").isNumber());

        mockMvc.perform(get("/api/patients/" + anna + "/follow-ups").header("Authorization", tokens.nurse()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.reason == 'Re-check throat')].source").value("ENCOUNTER"));
    }

    @Test
    void startVisitLinksTheEncounterAndCompletesTheFollowUp() throws Exception {
        FollowUp planned = followUps.createByStaff(anna, LocalDate.now(), LocalTime.of(9, 0), "Review");

        mockMvc.perform(post("/api/encounters").header("Authorization", tokens.doctor())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(encounterJson(", \"fromFollowUpId\":" + planned.getId())))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.fromFollowUpId").value(planned.getId()));

        assertThat(followUps.get(planned.getId()).getStatus()).isEqualTo(FollowUp.Status.COMPLETED);
    }

    @Test
    void diagnosisAndClassificationAreMandatory() throws Exception {
        mockMvc.perform(post("/api/encounters").header("Authorization", tokens.doctor())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"patientId\":%d,\"complaint\":\"Cough\"}".formatted(anna)))
                .andExpect(status().isBadRequest());
    }

    @Test
    void nurseCannotCreateAnEncounter() throws Exception {
        mockMvc.perform(post("/api/encounters").header("Authorization", tokens.nurse())
                        .contentType(MediaType.APPLICATION_JSON).content(encounterJson("")))
                .andExpect(status().isForbidden());
    }

    @Test
    void visitHistoryListsThePatientsEncounters() throws Exception {
        mockMvc.perform(post("/api/encounters").header("Authorization", tokens.doctor())
                        .contentType(MediaType.APPLICATION_JSON).content(encounterJson("")))
                .andExpect(status().isCreated());
        mockMvc.perform(get("/api/patients/" + anna + "/encounters").header("Authorization", tokens.nurse()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].diagnosis").value("Pharyngitis"))
                .andExpect(jsonPath("$[0].classification").value("Respiratory"));
    }

    @Test
    void recentVisitsCanBeLoadedForADateRange() throws Exception {
        mockMvc.perform(post("/api/encounters").header("Authorization", tokens.doctor())
                        .contentType(MediaType.APPLICATION_JSON).content(encounterJson("")))
                .andExpect(status().isCreated());
        LocalDate today = LocalDate.now();
        mockMvc.perform(get("/api/encounters").param("from", today.minusDays(30).toString())
                        .header("Authorization", tokens.nurse()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.diagnosis == 'Pharyngitis')]").exists());
        // the end before the start, or more than a year, is refused
        mockMvc.perform(get("/api/encounters").param("from", today.toString())
                        .param("to", today.minusDays(1).toString())
                        .header("Authorization", tokens.nurse()))
                .andExpect(status().isBadRequest());
        mockMvc.perform(get("/api/encounters").param("from", today.minusYears(2).toString())
                        .header("Authorization", tokens.nurse()))
                .andExpect(status().isBadRequest());
    }

    @Test
    void allergyCheckerKnowsMedicineGroups() {
        assertThat(AllergyChecker.check("Penicillin", "Amoxicillin 500mg")).isNotNull();
        assertThat(AllergyChecker.check("Aspirin / painkillers", "Ibuprofen 400mg")).isNotNull();
        assertThat(AllergyChecker.check("Penicillin", "Paracetamol 500mg")).isNull();
        assertThat(AllergyChecker.check("None", "Ibuprofen 400mg")).isNull();
    }
}
