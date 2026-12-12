package com.resortclinic.backend.demo;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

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

/**
 * The synthetic demo data (db/demo/V900) loads on H2 and is consistent: every checked-in guest can log in
 * with 1234, the follow-up planned at Anna's visit is in her room login, no stock is negative.
 * Own in-memory database, so the other tests keep the small data of db/migration.
 */
@SpringBootTest(properties = {
        "spring.flyway.locations=classpath:db/migration,classpath:db/demo",
        "spring.datasource.url=jdbc:h2:mem:demodata;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DEFAULT_NULL_ORDERING=HIGH"})
@AutoConfigureMockMvc
@Import(TestTokens.class)
@Transactional
class DemoDataTests {

    @Autowired private MockMvc mockMvc;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private TestTokens tokens;

    private long count(String sql) {
        return jdbc.queryForObject(sql, Long.class);
    }

    private String roomToken(String room) throws Exception {
        String body = mockMvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"%s\",\"password\":\"1234\",\"role\":\"patient\"}".formatted(room)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return "Bearer " + JsonPath.read(body, "$.token");
    }

    @Test
    void everyPartOfTheSystemHasData() {
        assertThat(count("SELECT COUNT(*) FROM patients")).isGreaterThanOrEqualTo(20);
        assertThat(count("SELECT COUNT(*) FROM encounters")).isGreaterThanOrEqualTo(20);
        assertThat(count("SELECT COUNT(DISTINCT classification_id) FROM encounters")).isEqualTo(7);
        assertThat(count("SELECT COUNT(DISTINCT status) FROM follow_ups")).isEqualTo(5);
        assertThat(count("SELECT COUNT(DISTINCT status) FROM emergency_alerts")).isEqualTo(5);
        assertThat(count("SELECT COUNT(*) FROM emergency_alerts WHERE status = 'PENDING_REVIEW'")).isZero(); // no nurse triage (V19, V903)
        assertThat(count("SELECT COUNT(*) FROM intake_forms")).isGreaterThanOrEqualTo(5);
        assertThat(count("SELECT COUNT(*) FROM password_reset_requests WHERE status = 'PENDING'")).isEqualTo(1);
        // guest_stays (V13 + V901): one open stay per guest in a room, closed stays for the guests who left,
        // and Anna's stay from last year (a returning guest = the same patient with two stays)
        assertThat(count("SELECT COUNT(*) FROM guest_stays WHERE checked_out_at IS NULL")).isEqualTo(count("""
                SELECT COUNT(*) FROM users WHERE role = 'PATIENT' AND phone_number IS NULL AND active AND patient_id IS NOT NULL"""));
        assertThat(count("SELECT COUNT(*) FROM guest_stays WHERE checked_out_at IS NOT NULL")).isGreaterThanOrEqualTo(4);
        assertThat(count("SELECT COUNT(*) FROM guest_stays s JOIN patients p ON p.id = s.patient_id "
                + "WHERE p.full_name = 'Anna Müller'")).isEqualTo(2);
        // the example query of docs/DATABASE.md: checked-out guests with their visits during the stay
        List<Map<String, Object>> left = jdbc.queryForList("""
                SELECT p.full_name, s.room, s.arrival_date, s.checked_out_at, s.check_out_type, COUNT(e.id) AS visits
                FROM guest_stays s
                JOIN patients p        ON p.id = s.patient_id
                LEFT JOIN encounters e ON e.patient_id = s.patient_id
                                      AND e.visit_datetime BETWEEN s.checked_in_at AND s.checked_out_at
                WHERE s.checked_out_at IS NOT NULL
                GROUP BY p.full_name, s.room, s.arrival_date, s.checked_out_at, s.check_out_type
                ORDER BY s.checked_out_at DESC""");
        assertThat(left).extracting(r -> r.get("full_name")).contains("Dmitri Volkov", "Claire Dubois", "Thomas Wright");
        assertThat(left.stream().mapToLong(r -> ((Number) r.get("visits")).longValue()).sum()).isGreaterThanOrEqualTo(3);
        assertThat(count("SELECT COUNT(*) FROM medication_batches WHERE quantity < 0")).isZero();
        assertThat(count("SELECT COUNT(*) FROM medication_batches WHERE expiry_date < CURRENT_DATE")).isGreaterThanOrEqualTo(1);
        // every prescription took its units from a batch
        assertThat(count("SELECT COUNT(*) FROM prescriptions p WHERE NOT EXISTS "
                + "(SELECT 1 FROM stock_movements m WHERE m.prescription_id = p.id)")).isZero();
    }

    @Test
    void checkedInGuestsMatchTheirRoomAndLogInWith1234() throws Exception {
        List<Map<String, Object>> rooms = jdbc.queryForList("""
                SELECT u.username, u.check_out_date, p.departure_date, p.place_of_stay, p.room FROM users u
                JOIN patients p ON p.id = u.patient_id WHERE u.role = 'PATIENT' AND u.phone_number IS NULL AND u.active""");
        assertThat(rooms).hasSizeGreaterThanOrEqualTo(13);
        for (Map<String, Object> r : rooms) {
            assertThat(r.get("check_out_date")).as("departure of %s", r.get("username")).isEqualTo(r.get("departure_date"));
            assertThat(r.get("username").toString()).endsWith("-" + r.get("room"));
            roomToken(r.get("username").toString());
        }
    }

    @Test
    void theFollowUpPlannedAtAnnasVisitIsInHerRoomLogin() throws Exception {
        mockMvc.perform(get("/api/appointments/mine").header("Authorization", roomToken("SR-214")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].reason").value("Check the blisters"))
                .andExpect(jsonPath("$[0].date").value(LocalDate.now().plusDays(2).toString()))
                .andExpect(jsonPath("$[0].source").value("ENCOUNTER"));
        // a missed appointment booked again is shown with its new booking
        mockMvc.perform(get("/api/appointments/mine").header("Authorization", roomToken("SR-305")))
                .andExpect(jsonPath("$[?(@.status == 'MISSED')].rebookedAs").isNotEmpty())
                .andExpect(jsonPath("$[?(@.status == 'REQUESTED')]").isNotEmpty());
    }

    @Test
    void theStaffPagesLoad() throws Exception {
        for (String url : List.of("/api/patients", "/api/encounters", "/api/medications", "/api/follow-ups",
                "/api/emergencies", "/api/medications/alerts", "/api/medications/movements",
                "/api/statistics/monthly", "/api/auth/room-accounts", "/api/auth/password-reset-requests", "/api/stays")) {
            mockMvc.perform(get(url).header("Authorization", tokens.doctor())).andExpect(status().isOk());
        }
        mockMvc.perform(get("/api/hotel/rooms").header("Authorization", tokens.hotel())).andExpect(status().isOk());
    }

    /** Inside 09:00–11:00 or 18:00–20:00 (clinic_settings), on a 30-minute slot when booked. */
    private static boolean inClinicHours(java.time.LocalTime t) {
        int m = t.getHour() * 60 + t.getMinute();
        return (m >= 9 * 60 && m < 11 * 60) || (m >= 18 * 60 && m < 20 * 60);
    }

    @Test
    void theDemoFollowsTheDoctorsDayOneDoctorThreeNursesAndBookingsOnlyInClinicHours() {
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM users WHERE role = 'DOCTOR'", Long.class)).isEqualTo(1L);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM users WHERE role = 'NURSE'", Long.class)).isEqualTo(3L);

        List<Map<String, Object>> bookings = jdbc.queryForList("SELECT appointment_date, appointment_time, status FROM follow_ups");
        assertThat(bookings).isNotEmpty().allSatisfy(b -> {
            java.time.LocalTime t = ((java.sql.Time) b.get("appointment_time")).toLocalTime();
            assertThat(inClinicHours(t)).as("booking at %s", t).isTrue();
            assertThat(t.getMinute() % 30).as("slot at %s", t).isZero();
        });
        // one doctor: never two active bookings in the same slot
        assertThat(jdbc.queryForObject("""
                SELECT COUNT(*) FROM (SELECT appointment_date, appointment_time FROM follow_ups WHERE status <> 'DECLINED'
                GROUP BY appointment_date, appointment_time HAVING COUNT(*) > 1) x""", Long.class)).isZero();

        // one doctor: a walk-in visit (not from a booking) never falls into the slot of an active booking that day
        List<Map<String, Object>> clashes = jdbc.queryForList("""
                SELECT e.complaint, e.visit_datetime, f.appointment_time FROM encounters e
                JOIN follow_ups f ON f.appointment_date = CAST(e.visit_datetime AS DATE) AND f.booked_slot IS NOT NULL
                WHERE e.follow_up_id IS NULL
                  AND CAST(e.visit_datetime AS TIME) >= f.appointment_time
                  AND CAST(e.visit_datetime AS TIME) < f.appointment_time + INTERVAL '30' MINUTE""");
        assertThat(clashes).as("walk-ins in a booked slot").isEmpty();

        // walk-in visits inside the hours; outside only after an emergency report
        List<String> outside = jdbc.queryForList("""
                SELECT complaint FROM encounters WHERE NOT (
                  (EXTRACT(HOUR FROM visit_datetime) BETWEEN 9 AND 10) OR (EXTRACT(HOUR FROM visit_datetime) BETWEEN 18 AND 19))
                ORDER BY complaint""", String.class);
        assertThat(outside).hasSize(4).allSatisfy(c -> assertThat(c).containsAnyOf("chest", "coral", "sun", "nuts"));
    }
}
