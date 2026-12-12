package com.resortclinic.backend.ai;

import java.util.Map;

/** Languages of the interpreter and the intake form (same codes as the frontend). */
final class Languages {

    /** code -> English name (used in the AI instructions). */
    static final Map<String, String> NAMES = Map.ofEntries(
            Map.entry("en", "English"), Map.entry("ar", "Arabic"), Map.entry("ru", "Russian"),
            Map.entry("de", "German"), Map.entry("fr", "French"), Map.entry("it", "Italian"),
            Map.entry("pl", "Polish"), Map.entry("es", "Spanish"), Map.entry("uk", "Ukrainian"),
            Map.entry("tr", "Turkish"), Map.entry("cs", "Czech"), Map.entry("nl", "Dutch"),
            Map.entry("zh", "Chinese (Simplified)"));

    private Languages() {
    }

    static boolean isKnown(String code) {
        return code != null && NAMES.containsKey(code);
    }

    static String name(String code) {
        return NAMES.getOrDefault(code, code);
    }

    /** Azure Translator uses "zh-Hans" for simplified Chinese. */
    static String azureCode(String code) {
        return "zh".equals(code) ? "zh-Hans" : code;
    }
}
