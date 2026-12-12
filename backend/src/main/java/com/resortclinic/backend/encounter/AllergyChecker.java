package com.resortclinic.backend.encounter;

import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Warns when a prescribed medicine matches a patient allergy.
 * Same rules as src/utils/allergyCheck.js in the React app.
 */
public final class AllergyChecker {

    /** allergy word -> medicine names that belong to that group */
    private static final Map<String, List<String>> GROUPS = Map.of(
            "penicillin", List.of("penicillin", "amoxicillin", "ampicillin", "augmentin", "flucloxacillin"),
            "aspirin", List.of("aspirin", "acetylsalicylic"),
            "painkiller", List.of("aspirin", "ibuprofen", "diclofenac", "naproxen"),
            "ibuprofen", List.of("ibuprofen"),
            "nsaid", List.of("aspirin", "ibuprofen", "diclofenac", "naproxen"),
            "sulfa", List.of("sulfamethoxazole", "co-trimoxazole"));

    private AllergyChecker() {
    }

    /** Returns a warning text, or null when there is no known conflict. */
    public static String check(String allergies, String medicationName) {
        if (allergies == null || allergies.isBlank() || medicationName == null) return null;
        String allergyText = allergies.toLowerCase(Locale.ROOT);
        String med = medicationName.toLowerCase(Locale.ROOT);
        if (allergyText.equals("none")) return null;

        String firstWord = med.split("[\\s\\d]")[0];
        if (!firstWord.isBlank() && allergyText.contains(firstWord)) {
            return "Patient is allergic to " + allergies + " – check " + medicationName + ".";
        }
        for (Map.Entry<String, List<String>> group : GROUPS.entrySet()) {
            if (allergyText.contains(group.getKey()) && group.getValue().stream().anyMatch(med::contains)) {
                return "Patient is allergic to " + group.getKey() + " – " + medicationName + " belongs to that group.";
            }
        }
        return null;
    }
}
