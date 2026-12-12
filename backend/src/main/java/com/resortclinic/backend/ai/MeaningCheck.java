package com.resortclinic.backend.ai;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Safety checks of a translation beyond the numbers (clinical feedback, Dec 2026 – Sila error handling).
 * They do not judge the translation themselves; they ask the doctor to look again when something important may
 * have been lost:
 *  - a negation ("I do NOT have diabetes"): compared with the back-translation, which is in the same language
 *  - a medicine name from the glossary (INN names): the back-translation must name the same medicine
 * The glossary is small and hand-checked on purpose; bigger terminologies (RxNorm, SNOMED CT) are listed in
 * docs/AI-FEATURES.md with their licence and language limits.
 */
final class MeaningCheck {

    /** Words that make a sentence negative, per language (lower case, whole words). */
    private static final Map<String, Set<String>> NEGATIONS = Map.of(
            "en", Set.of("not", "no", "never", "don't", "dont", "doesn't", "doesnt", "didn't", "didnt", "isn't", "haven't",
                    "hasn't", "can't", "cannot", "won't", "without", "none", "nothing", "neither", "nor"),
            "ar", Set.of("لا", "ليس", "ليست", "لست", "لم", "لن", "ما", "بدون", "غير", "مش", "ماعنديش"),
            "de", Set.of("nicht", "kein", "keine", "keinen", "keinem", "keiner", "nie", "niemals", "ohne", "nichts", "weder"),
            "it", Set.of("non", "mai", "nessun", "nessuna", "nessuno", "senza", "niente", "nulla", "né"),
            "ru", Set.of("не", "нет", "никогда", "без", "ни", "ничего", "никаких"),
            "pl", Set.of("nie", "nigdy", "bez", "żaden", "żadna", "żadne", "nic", "ani"));

    /** Medicine names (INN) that must appear unchanged: glossary of the clinic's stock and common allergies. */
    static final Set<String> MEDICINES = Set.of(
            "paracetamol", "acetaminophen", "ibuprofen", "diclofenac", "aspirin", "amoxicillin", "penicillin",
            "azithromycin", "ciprofloxacin", "metronidazole", "loperamide", "omeprazole", "cetirizine", "loratadine",
            "hydrocortisone", "prednisolone", "salbutamol", "adrenaline", "epinephrine", "insulin", "metformin",
            "warfarin", "heparin", "clopidogrel", "ondansetron", "metoclopramide", "tramadol", "codeine", "morphine");

    private static final Pattern WORD = Pattern.compile("[\\p{L}']+");

    private MeaningCheck() {
    }

    static List<String> words(String text) {
        List<String> words = new ArrayList<>();
        var m = WORD.matcher(Normalizer.normalize(String.valueOf(text), Normalizer.Form.NFC).toLowerCase(Locale.ROOT));
        while (m.find()) words.add(m.group());
        return words;
    }

    static boolean negative(String text, String language) {
        Set<String> list = NEGATIONS.getOrDefault(language, Set.of());
        return words(text).stream().anyMatch(list::contains);
    }

    /** Warnings for the doctor (empty = nothing to check). backTranslation is in the language of the original. */
    static List<String> check(String original, String from, String to, String translation, String backTranslation) {
        List<String> warnings = new ArrayList<>();
        if (backTranslation != null && !backTranslation.isBlank()
                && negative(original, from) != negative(backTranslation, from)) {
            warnings.add(negative(original, from)
                    ? "Check the meaning: the original says \"not / no\", but the back-translation does not – a negation may be lost."
                    : "Check the meaning: the back-translation says \"not / no\", but the original does not.");
        }
        List<String> said = words(original);
        // Checked in the back-translation (same language as the original): Italian "amoxicillina" or Polish
        // "amoksycylina" are correct spellings, but the back-translation must give the same name again.
        List<String> kept = words(backTranslation);
        for (String medicine : MEDICINES) {
            if (said.contains(medicine) && backTranslation != null && !backTranslation.isBlank() && !kept.contains(medicine)) {
                warnings.add("Check the medicine name: \"" + medicine + "\" is not in the back-translation.");
            }
        }
        return warnings;
    }
}
