package com.resortclinic.backend.intake;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * The rules of the 31-question intake form (same numbering as src/data/intakeTranslations.js, 1-based).
 *   1-13 today's complaint · 14-18 allergies · 19-20 medicines · 21-28 history · 29-30 women only · 31 insurance
 */
public final class IntakeRules {

    public static final int QUESTION_COUNT = 31;

    /** "If yes, please specify" is required for these questions (TA comment 2). */
    public static final Set<Integer> DETAIL_QUESTIONS = Set.of(13, 14, 17, 19, 27, 28, 31);

    /** Only asked (and only mandatory) for women. */
    public static final Set<Integer> WOMEN_ONLY = Set.of(29, 30);

    private static final Map<Integer, String> HISTORY = new LinkedHashMap<>();
    private static final Map<Integer, String> COMPLAINT_CLASSIFICATION = new LinkedHashMap<>();

    static {
        HISTORY.put(21, "High blood pressure");
        HISTORY.put(22, "Diabetes");
        HISTORY.put(23, "Heart disease");
        HISTORY.put(24, "Asthma or lung disease");
        HISTORY.put(25, "Epilepsy or seizures");
        HISTORY.put(26, "Kidney or liver disease");

        COMPLAINT_CLASSIFICATION.put(4, "Cardiac");
        COMPLAINT_CLASSIFICATION.put(3, "Respiratory");
        COMPLAINT_CLASSIFICATION.put(1, "Respiratory");
        COMPLAINT_CLASSIFICATION.put(2, "Respiratory");
        COMPLAINT_CLASSIFICATION.put(5, "Gastrointestinal");
        COMPLAINT_CLASSIFICATION.put(6, "Gastrointestinal");
        COMPLAINT_CLASSIFICATION.put(7, "Gastrointestinal");
        COMPLAINT_CLASSIFICATION.put(11, "Injury / Trauma");
        COMPLAINT_CLASSIFICATION.put(9, "Heat-related");
        COMPLAINT_CLASSIFICATION.put(10, "Skin & Allergy");
    }

    private IntakeRules() {
    }

    public record Answer(String answer, String details) {
        public boolean yes() {
            return "YES".equalsIgnoreCase(answer);
        }
        public boolean answered() {
            return "YES".equalsIgnoreCase(answer) || "NO".equalsIgnoreCase(answer);
        }
        public String detailsOr(String fallback) {
            return details == null || details.isBlank() ? fallback : details.trim();
        }
    }

    /** Every problem that stops the form from being saved (empty list = valid). */
    public static List<String> problems(Map<Integer, Answer> answers, boolean female) {
        List<String> problems = new ArrayList<>();
        for (int q = 1; q <= QUESTION_COUNT; q++) {
            if (WOMEN_ONLY.contains(q) && !female) continue;
            Answer a = answers.get(q);
            if (a == null || !a.answered()) {
                problems.add("Question " + q + " needs Yes or No.");
            } else if (a.yes() && DETAIL_QUESTIONS.contains(q) && (a.details() == null || a.details().isBlank())) {
                problems.add("Question " + q + ": please specify.");
            }
        }
        return problems;
    }

    private static boolean yes(Map<Integer, Answer> answers, int q) {
        Answer a = answers.get(q);
        return a != null && a.yes();
    }

    /** Text saved in patient.allergies. */
    public static String allergies(Map<Integer, Answer> a) {
        List<String> parts = new ArrayList<>();
        if (yes(a, 14)) parts.add(a.get(14).detailsOr("Medicine allergy"));
        if (yes(a, 15)) parts.add("Penicillin / antibiotics");
        if (yes(a, 16)) parts.add("Aspirin / painkillers");
        if (yes(a, 17)) parts.add("Food: " + a.get(17).detailsOr("unspecified"));
        if (yes(a, 18)) parts.add("History of severe allergic reaction");
        return parts.isEmpty() ? "None" : String.join(", ", parts);
    }

    /** Text saved in patient.chronic_diseases. */
    public static String chronicDiseases(Map<Integer, Answer> a) {
        List<String> parts = new ArrayList<>();
        HISTORY.forEach((q, label) -> {
            if (yes(a, q)) parts.add(label);
        });
        if (yes(a, 27)) parts.add(a.get(27).detailsOr("Other long-term illness"));
        if (yes(a, 28)) parts.add("Surgery: " + a.get(28).detailsOr("unspecified"));
        return String.join(", ", parts);
    }

    /** Text saved in patient.current_medicines. */
    public static String currentMedicines(Map<Integer, Answer> a) {
        List<String> parts = new ArrayList<>();
        if (yes(a, 19)) parts.add(a.get(19).detailsOr("Yes"));
        if (yes(a, 20)) parts.add("Takes blood thinners");
        return String.join(", ", parts);
    }

    /** Safety warnings shown to the nurse and doctor. */
    public static List<String> warnings(Map<Integer, Answer> a) {
        List<String> w = new ArrayList<>();
        if (yes(a, 14) || yes(a, 15) || yes(a, 16) || yes(a, 17) || yes(a, 18)) w.add("Allergy reported – check before prescribing.");
        if (yes(a, 18)) w.add("History of severe allergic reaction.");
        if (yes(a, 20)) w.add("Takes blood thinners – bleeding risk.");
        if (yes(a, 29)) w.add("May be pregnant – check medicines and X-rays.");
        return w;
    }

    /** First matching complaint decides the suggested case classification (null = no suggestion). */
    public static String suggestedClassification(Map<Integer, Answer> a) {
        return COMPLAINT_CLASSIFICATION.entrySet().stream()
                .filter(e -> yes(a, e.getKey()))
                .map(Map.Entry::getValue)
                .findFirst()
                .orElse(null);
    }
}
