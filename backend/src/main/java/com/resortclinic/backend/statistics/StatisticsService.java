package com.resortclinic.backend.statistics;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.Date;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.format.TextStyle;
import java.util.List;
import java.util.Locale;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/**
 * The ONE calculation of the clinic's monthly figures. The doctor's Statistics page (GET /api/statistics/monthly)
 * and the hotels' dashboard (GET /api/hotel/statistics) both use it, so they always show the same numbers.
 * Everything comes from the saved data (plain SQL on the tables) – nothing is typed in by hand.
 * Only counts and percentages: no names, rooms or a single guest's diagnosis.
 */
@Service
public class StatisticsService {

    public record Group(String label, long count, BigDecimal percent) {
    }

    public record Day(LocalDate date, long count) {
    }

    /** ownHotel* are only filled for a hotel reception (its own guests' share); null/empty otherwise. */
    public record Report(String month, String title, long totalCases, long patientsSeen,
                         List<Group> byClassification, List<Group> byNationality, List<Group> byPlaceOfStay,
                         List<Group> byPatientType, List<Day> casesPerDay,
                         long followUpsCompleted, long followUpsMissed, long emergencies, List<Group> topMedicines,
                         String ownHotel, Long ownHotelCases, List<Group> ownHotelByClassification) {
    }

    private static final String IN_MONTH = "e.visit_datetime >= ? AND e.visit_datetime < ?";

    private final JdbcTemplate jdbc;

    public StatisticsService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** Percentage = cases in a group ÷ total cases × 100, rounded to one decimal. */
    public static BigDecimal percent(long part, long total) {
        if (total == 0) return BigDecimal.ZERO.setScale(1);
        return BigDecimal.valueOf(part * 100.0 / total).setScale(1, RoundingMode.HALF_UP);
    }

    /** ownHotel = the hotel name of a reception account, or null (doctor, central hotel system). */
    public Report report(YearMonth ym, String ownHotel) {
        Date from = Date.valueOf(ym.atDay(1));
        Date to = Date.valueOf(ym.plusMonths(1).atDay(1));

        long total = count("SELECT COUNT(*) FROM encounters e WHERE " + IN_MONTH, from, to);
        long patientsSeen = count("SELECT COUNT(DISTINCT e.patient_id) FROM encounters e WHERE " + IN_MONTH, from, to);

        List<Group> byClassification = groups("""
                SELECT c.name AS label, COUNT(*) AS n FROM encounters e
                JOIN classifications c ON c.id = e.classification_id
                WHERE %s GROUP BY c.name ORDER BY n DESC, label""".formatted(IN_MONTH), total, from, to);
        List<Group> byNationality = groups("""
                SELECT COALESCE(p.nationality, 'Unknown') AS label, COUNT(*) AS n FROM encounters e
                JOIN patients p ON p.id = e.patient_id
                WHERE %s GROUP BY COALESCE(p.nationality, 'Unknown') ORDER BY n DESC, label""".formatted(IN_MONTH),
                total, from, to);
        List<Group> byPlace = groups("""
                SELECT COALESCE(p.place_of_stay, 'Unknown') AS label, COUNT(*) AS n FROM encounters e
                JOIN patients p ON p.id = e.patient_id
                WHERE %s GROUP BY COALESCE(p.place_of_stay, 'Unknown') ORDER BY n DESC, label"""
                .formatted(IN_MONTH), total, from, to);
        List<Group> byType = groups("""
                SELECT p.patient_type AS label, COUNT(*) AS n FROM encounters e
                JOIN patients p ON p.id = e.patient_id
                WHERE %s GROUP BY p.patient_type ORDER BY n DESC, label""".formatted(IN_MONTH), total, from, to);
        List<Day> perDay = jdbc.query("""
                SELECT CAST(e.visit_datetime AS DATE) AS d, COUNT(*) AS n FROM encounters e
                WHERE %s GROUP BY CAST(e.visit_datetime AS DATE) ORDER BY d""".formatted(IN_MONTH),
                (rs, i) -> new Day(rs.getDate("d").toLocalDate(), rs.getLong("n")), from, to);

        long completed = count("SELECT COUNT(*) FROM follow_ups WHERE status = 'COMPLETED'"
                + " AND appointment_date >= ? AND appointment_date < ?", from, to);
        long missed = count("SELECT COUNT(*) FROM follow_ups WHERE status = 'MISSED'"
                + " AND appointment_date >= ? AND appointment_date < ?", from, to);
        long emergencies = count("SELECT COUNT(*) FROM emergency_alerts WHERE created_at >= ? AND created_at < ?",
                from, to);

        long units = count("""
                SELECT COALESCE(SUM(pr.quantity), 0) FROM prescriptions pr
                JOIN encounters e ON e.id = pr.encounter_id WHERE %s""".formatted(IN_MONTH), from, to);
        List<Group> topMedicines = groups("""
                SELECT m.name AS label, SUM(pr.quantity) AS n FROM prescriptions pr
                JOIN encounters e ON e.id = pr.encounter_id
                JOIN medications m ON m.id = pr.medication_id
                WHERE %s GROUP BY m.name ORDER BY n DESC, label LIMIT 5""".formatted(IN_MONTH), units, from, to);

        Long ownCases = null;
        List<Group> ownByClassification = List.of();
        if (ownHotel != null) {
            ownCases = count("""
                    SELECT COUNT(*) FROM encounters e JOIN patients p ON p.id = e.patient_id
                    WHERE %s AND p.place_of_stay = ?""".formatted(IN_MONTH), from, to, ownHotel);
            ownByClassification = groups("""
                    SELECT c.name AS label, COUNT(*) AS n FROM encounters e
                    JOIN patients p ON p.id = e.patient_id
                    JOIN classifications c ON c.id = e.classification_id
                    WHERE %s AND p.place_of_stay = ? GROUP BY c.name ORDER BY n DESC, label"""
                    .formatted(IN_MONTH), ownCases, from, to, ownHotel);
        }

        String title = ym.getMonth().getDisplayName(TextStyle.FULL, Locale.ENGLISH) + " " + ym.getYear()
                + " Clinic Report";
        return new Report(ym.toString(), title, total, patientsSeen, byClassification, byNationality, byPlace, byType,
                perDay, completed, missed, emergencies, topMedicines, ownHotel, ownCases, ownByClassification);
    }

    private long count(String sql, Object... args) {
        Long n = jdbc.queryForObject(sql, Long.class, args);
        return n == null ? 0 : n;
    }

    private List<Group> groups(String sql, long total, Object... args) {
        return jdbc.query(sql, (rs, i) -> new Group(rs.getString("label"), rs.getLong("n"),
                percent(rs.getLong("n"), total)), args);
    }
}
