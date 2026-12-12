package com.resortclinic.backend.ai;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Safety check for the interpreter: doses, times and other numbers must be the same in the original
 * and in the translation ("500 mg twice a day for 5 days"). Arabic-Indic digits count as digits.
 */
final class NumberCheck {

    private static final Pattern NUMBER = Pattern.compile("\\d+(?:[.,]\\d+)?");

    private NumberCheck() {
    }

    static List<String> numbers(String text) {
        StringBuilder western = new StringBuilder();
        for (char c : String.valueOf(text).toCharArray()) {
            if (c >= '٠' && c <= '٩') western.append((char) ('0' + c - '٠'));      // Arabic-Indic
            else if (c >= '۰' && c <= '۹') western.append((char) ('0' + c - '۰')); // Persian
            else if (c == '٫') western.append('.');                                         // Arabic decimal sign
            else western.append(c);
        }
        List<String> found = new ArrayList<>();
        Matcher m = NUMBER.matcher(western);
        while (m.find()) found.add(m.group().replace(',', '.'));
        found.sort(null);
        return found;
    }

    /** A warning when the numbers differ, otherwise null. */
    static String compare(String original, String translation) {
        List<String> a = numbers(original);
        List<String> b = numbers(translation);
        if (a.equals(b)) return null;
        return "Check the numbers: the original has " + (a.isEmpty() ? "none" : String.join(", ", a))
                + ", the translation has " + (b.isEmpty() ? "none" : String.join(", ", b)) + ".";
    }
}
