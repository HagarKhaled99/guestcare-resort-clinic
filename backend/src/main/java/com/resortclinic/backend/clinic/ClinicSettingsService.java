package com.resortclinic.backend.clinic;

import java.time.LocalTime;
import java.util.ArrayList;
import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * Clinic settings (owner: Hagar, clinical feedback Dec 2026): working hours in one or two periods and the doctor's
 * phone for the emergency page. One row in clinic_settings (Flyway V15).
 */
@Service
public class ClinicSettingsService {

    public static final int SLOT_MINUTES = 30;

    /** evening* are null when the clinic opens only once a day. */
    public record ClinicSettings(String doctorName, String doctorPhone, LocalTime morningStart, LocalTime morningEnd,
                                 LocalTime eveningStart, LocalTime eveningEnd) {
    }

    private final JdbcTemplate jdbc;

    public ClinicSettingsService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Transactional(readOnly = true)
    public ClinicSettings get() {
        return jdbc.queryForObject("SELECT doctor_name, doctor_phone, morning_start, morning_end, evening_start, evening_end "
                + "FROM clinic_settings WHERE id = 1", (rs, i) -> new ClinicSettings(rs.getString(1), rs.getString(2),
                time(rs.getObject(3, LocalTime.class)), time(rs.getObject(4, LocalTime.class)),
                time(rs.getObject(5, LocalTime.class)), time(rs.getObject(6, LocalTime.class))));
    }

    private static LocalTime time(LocalTime t) {
        return t == null ? null : t.withSecond(0).withNano(0);
    }

    @Transactional
    public ClinicSettings update(ClinicSettings s) {
        check(s);
        jdbc.update("UPDATE clinic_settings SET doctor_name = ?, doctor_phone = ?, morning_start = ?, morning_end = ?, "
                        + "evening_start = ?, evening_end = ?, updated_at = CURRENT_TIMESTAMP WHERE id = 1",
                s.doctorName().trim(), s.doctorPhone().trim(), s.morningStart(), s.morningEnd(), s.eveningStart(), s.eveningEnd());
        return get();
    }

    static void check(ClinicSettings s) {
        if (s.doctorName() == null || s.doctorName().isBlank()) throw bad("Enter the doctor's name.");
        if (s.doctorPhone() == null || !s.doctorPhone().trim().matches("\\+\\d{1,4} ?\\d{6,12}")) {
            throw bad("The doctor's phone must look like +20 1001234567.");
        }
        if (s.morningStart() == null || s.morningEnd() == null || !s.morningStart().isBefore(s.morningEnd())) {
            throw bad("The first period must start before it ends.");
        }
        boolean evening = s.eveningStart() != null || s.eveningEnd() != null;
        if (evening && (s.eveningStart() == null || s.eveningEnd() == null || !s.eveningStart().isBefore(s.eveningEnd()))) {
            throw bad("The second period must start before it ends (or leave both empty).");
        }
        if (evening && s.eveningStart().isBefore(s.morningEnd())) throw bad("The second period must start after the first one ends.");
        for (LocalTime t : new LocalTime[] {s.morningStart(), s.morningEnd(), s.eveningStart(), s.eveningEnd()}) {
            if (t != null && t.getMinute() % SLOT_MINUTES != 0) throw bad("Use full or half hours (e.g. 09:00, 18:30).");
        }
    }

    /** The times a patient can book: every 30 minutes inside the periods (the last one starts 30 min before the end). */
    @Transactional(readOnly = true)
    public List<LocalTime> slots() {
        ClinicSettings s = get();
        List<LocalTime> slots = new ArrayList<>();
        addSlots(slots, s.morningStart(), s.morningEnd());
        if (s.eveningStart() != null) addSlots(slots, s.eveningStart(), s.eveningEnd());
        return List.copyOf(slots);
    }

    private static void addSlots(List<LocalTime> slots, LocalTime from, LocalTime to) {
        for (LocalTime t = from; t.plusMinutes(SLOT_MINUTES).compareTo(to) <= 0 && !t.isBefore(from); t = t.plusMinutes(SLOT_MINUTES)) {
            slots.add(t);
            if (t.plusMinutes(SLOT_MINUTES).equals(LocalTime.MIDNIGHT)) break;
        }
    }

    private static ResponseStatusException bad(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }
}
