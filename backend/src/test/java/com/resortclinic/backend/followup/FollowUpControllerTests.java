package com.resortclinic.backend.followup;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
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
import org.springframework.transaction.annotation.Transactional;

import com.jayway.jsonpath.JsonPath;
import com.resortclinic.backend.support.TestTokens;
import com.resortclinic.backend.user.Role;
import com.resortclinic.backend.user.User;
import com.resortclinic.backend.user.UserRepository;

@SpringBootTest
@AutoConfigureMockMvc
@Import(TestTokens.class)
@Transactional
class FollowUpControllerTests {

    @Autowired private MockMvc mockMvc;
    @Autowired private TestTokens tokens;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private UserRepository users;
    @Autowired private FollowUpService service;

    private Long annaId;
    private String patientToken;
    private final LocalDate day = LocalDate.now().plusDays(40);

    @BeforeEach
    void createPatientAccount() {
        annaId = jdbc.queryForObject("SELECT id FROM patients WHERE full_name = 'Anna Müller'", Long.class);
        users.save(User.patientAccount("Anna Müller", "test-anna", "-", annaId));
        patientToken = tokens.bearer("test-anna", "Anna Müller", Role.PATIENT);
    }

    private String createJson(String time) {
        return """
                {"patientId":%d,"date":"%s","time":"%s","reason":"Ankle review"}""".formatted(annaId, day, time);
    }

    @Test
    void nurseCreatesAFollowUp() throws Exception {
        mockMvc.perform(post("/api/follow-ups").header("Authorization", tokens.nurse())
                        .contentType(MediaType.APPLICATION_JSON).content(createJson("10:00")))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("UPCOMING"))
                .andExpect(jsonPath("$.source").value("STAFF"))
                .andExpect(jsonPath("$.time").value("10:00"));
    }

    @Test
    void doubleBookingTheSameSlotIsRefused() throws Exception {
        mockMvc.perform(post("/api/follow-ups").header("Authorization", tokens.nurse())
                        .contentType(MediaType.APPLICATION_JSON).content(createJson("10:30")))
                .andExpect(status().isCreated());
        mockMvc.perform(post("/api/follow-ups").header("Authorization", tokens.doctor())
                        .contentType(MediaType.APPLICATION_JSON).content(createJson("10:30")))
                .andExpect(status().isConflict())
                .andExpect(status().reason(org.hamcrest.Matchers.containsString("already booked")));
    }

    @Test
    void patientBooksAndNurseConfirms() throws Exception {
        String body = mockMvc.perform(post("/api/appointments").header("Authorization", patientToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"date\":\"%s\",\"time\":\"09:30\",\"reason\":\"Sunburn\"}".formatted(day)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("REQUESTED"))
                .andExpect(jsonPath("$.source").value("PATIENT_BOOKING"))
                .andReturn().getResponse().getContentAsString();
        Integer id = JsonPath.read(body, "$.id");

        mockMvc.perform(patch("/api/follow-ups/" + id + "/confirm").header("Authorization", tokens.nurse()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UPCOMING"));

        mockMvc.perform(get("/api/appointments/mine").header("Authorization", patientToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].status").value("UPCOMING"));
    }

    @Test
    void declinedRequestFreesTheSlot() throws Exception {
        FollowUp request = service.book(annaId, day, LocalTime.of(10, 0), "Rash", LocalDate.now());
        assertThat(service.freeSlots(day, LocalDate.now(), LocalTime.now())).doesNotContain("10:00");

        mockMvc.perform(patch("/api/follow-ups/" + request.getId() + "/decline").header("Authorization", tokens.nurse()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("DECLINED"));

        mockMvc.perform(get("/api/appointments/free-slots").param("date", day.toString())
                        .header("Authorization", patientToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@ == '10:00')]").isNotEmpty());
    }

    /**
     * The portal must show what the doctor's schedule shows: every patient's booking and the walk-in visits.
     * (The patient's browser only knows her/his own bookings, so the free times always come from here.)
     */
    @Test
    void freeSlotsLeaveOutOtherPatientsBookingsAndWalkInVisits() throws Exception {
        // another patient booked 09:30 (staff), a walk-in patient was seen at 10:10 (no booking)
        mockMvc.perform(post("/api/follow-ups").header("Authorization", tokens.nurse())
                        .contentType(MediaType.APPLICATION_JSON).content(createJson("09:30")))
                .andExpect(status().isCreated());
        jdbc.update("""
                INSERT INTO encounters (patient_id, doctor_id, classification_id, visit_datetime, complaint, diagnosis)
                VALUES (?, (SELECT id FROM users WHERE username = 'doctor'), (SELECT MIN(id) FROM classifications), ?, 'Walk-in', 'Sunburn')""",
                annaId, day.atTime(10, 10));

        mockMvc.perform(get("/api/appointments/free-slots").param("date", day.toString())
                        .header("Authorization", patientToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@ == '09:00')]").isNotEmpty())
                .andExpect(jsonPath("$[?(@ == '09:30')]").isEmpty())   // booked by someone else
                .andExpect(jsonPath("$[?(@ == '10:00')]").isEmpty())   // the doctor sees the walk-in patient
                .andExpect(jsonPath("$[?(@ == '10:30')]").isNotEmpty());

        mockMvc.perform(post("/api/appointments").header("Authorization", patientToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"date\":\"%s\",\"time\":\"10:00\",\"reason\":\"x\"}".formatted(day)))
                .andExpect(status().isConflict());
    }

    @Test
    void patientCanOnlyBookClinicSlots() throws Exception {
        mockMvc.perform(post("/api/appointments").header("Authorization", patientToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"date\":\"%s\",\"time\":\"22:15\",\"reason\":\"x\"}".formatted(day)))
                .andExpect(status().isBadRequest());
    }

    @Test
    void overdueIsCalculatedNotStored() {
        FollowUp past = service.createByStaff(annaId, LocalDate.now().minusDays(2), LocalTime.of(19, 0), "Check");
        assertThat(past.getStatus()).isEqualTo(FollowUp.Status.UPCOMING);
        assertThat(past.displayStatus(LocalDate.now())).isEqualTo("OVERDUE");
    }

    @Test
    void startVisitCompletesTheFollowUp() {
        FollowUp f = service.createByStaff(annaId, LocalDate.now(), LocalTime.of(9, 30), "Re-check");
        service.completeWithEncounter(f.getId(), null);
        assertThat(service.get(f.getId()).getStatus()).isEqualTo(FollowUp.Status.COMPLETED);
    }

    @Test
    void patientsCannotSeeTheStaffList() throws Exception {
        mockMvc.perform(get("/api/follow-ups").header("Authorization", patientToken))
                .andExpect(status().isForbidden());
    }

    /** An upcoming follow-up of Anna that was then marked as missed. */
    private Long missedFollowUp(String time) throws Exception {
        String body = mockMvc.perform(post("/api/follow-ups").header("Authorization", tokens.nurse())
                        .contentType(MediaType.APPLICATION_JSON).content(createJson(time)))
                .andReturn().getResponse().getContentAsString();
        Long id = ((Number) JsonPath.read(body, "$.id")).longValue();
        mockMvc.perform(patch("/api/follow-ups/" + id + "/missed").header("Authorization", tokens.nurse()))
                .andExpect(jsonPath("$.status").value("MISSED"));
        return id;
    }

    @Test
    void staffCanUndoMissed() throws Exception {
        Long id = missedFollowUp("18:00");
        mockMvc.perform(patch("/api/follow-ups/" + id + "/undo-missed").header("Authorization", tokens.doctor()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UPCOMING"));
        mockMvc.perform(patch("/api/follow-ups/" + id + "/undo-missed").header("Authorization", tokens.doctor()))
                .andExpect(status().isConflict());
    }

    @Test
    void reschedulingAMissedAppointmentMakesItUpcomingAgain() throws Exception {
        Long id = missedFollowUp("18:30");
        mockMvc.perform(patch("/api/follow-ups/" + id + "/reschedule").header("Authorization", tokens.nurse())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"date\":\"%s\",\"time\":\"19:00\"}".formatted(day.plusDays(1))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UPCOMING"))
                .andExpect(jsonPath("$.time").value("19:00"));
    }

    @Test
    void thePatientBooksAMissedAppointmentAgainOnce() throws Exception {
        Long id = missedFollowUp("19:00");
        String rebook = "{\"date\":\"%s\",\"time\":\"18:30\"}".formatted(day.plusDays(2));
        mockMvc.perform(post("/api/appointments/" + id + "/rebook").header("Authorization", patientToken)
                        .contentType(MediaType.APPLICATION_JSON).content(rebook))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("REQUESTED"))
                .andExpect(jsonPath("$.reason").value("Ankle review"));
        // the missed one stays missed (statistics) and points to the new booking
        mockMvc.perform(get("/api/appointments/mine").header("Authorization", patientToken))
                .andExpect(jsonPath("$[?(@.id == " + id + ")].status").value("MISSED"))
                .andExpect(jsonPath("$[?(@.id == " + id + ")].rebookedAs").isNotEmpty());
        // only once
        mockMvc.perform(post("/api/appointments/" + id + "/rebook").header("Authorization", patientToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"date\":\"%s\",\"time\":\"19:30\"}".formatted(day.plusDays(2))))
                .andExpect(status().isConflict());
    }

    @Test
    void aPatientCannotRebookSomeoneElsesAppointment() throws Exception {
        Long ivanId = jdbc.queryForObject("SELECT id FROM patients WHERE full_name = 'Ivan Petrov'", Long.class);
        String body = mockMvc.perform(post("/api/follow-ups").header("Authorization", tokens.nurse())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"patientId\":%d,\"date\":\"%s\",\"time\":\"09:00\",\"reason\":\"BP check\"}".formatted(ivanId, day)))
                .andReturn().getResponse().getContentAsString();
        Long id = ((Number) JsonPath.read(body, "$.id")).longValue();
        mockMvc.perform(patch("/api/follow-ups/" + id + "/missed").header("Authorization", tokens.nurse()));
        mockMvc.perform(post("/api/appointments/" + id + "/rebook").header("Authorization", patientToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"date\":\"%s\",\"time\":\"19:00\"}".formatted(day.plusDays(3))))
                .andExpect(status().isNotFound());
    }

    @Test
    void staffCannotPlanOrMoveAVisitOutsideTheClinicHours() throws Exception {
        mockMvc.perform(post("/api/follow-ups").header("Authorization", tokens.nurse())
                        .contentType(MediaType.APPLICATION_JSON).content(createJson("14:00")))
                .andExpect(status().isBadRequest());
        Long id = ((Number) JsonPath.read(mockMvc.perform(post("/api/follow-ups").header("Authorization", tokens.nurse())
                        .contentType(MediaType.APPLICATION_JSON).content(createJson("18:00")))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString(), "$.id")).longValue();
        mockMvc.perform(patch("/api/follow-ups/" + id + "/reschedule").header("Authorization", tokens.nurse())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"date\":\"%s\",\"time\":\"12:00\"}".formatted(day.plusDays(1))))
                .andExpect(status().isBadRequest());
    }
}
