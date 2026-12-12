package com.resortclinic.backend.ai;

import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * Reads a scanned / photographed intake form with Gemini and returns SUGGESTIONS for the nurse.
 * Nothing is saved here and the file is not kept: the nurse checks every answer and then saves the form
 * with the normal intake endpoint. An answer that cannot be read stays empty – it is never turned into "NO".
 */
@Service
public class IntakeScanService {

    public static final long MAX_BYTES = 10L * 1024 * 1024;       // one file
    public static final long MAX_TOTAL_BYTES = 14L * 1024 * 1024; // all files together (Gemini accepts about 20 MB per request)
    public static final int MAX_FILES = 6;

    public record Question(int number, String text, String english) {
    }

    /** answer: "YES" / "NO" / null · status: "clear" / "unclear" / "empty". */
    public record Answer(int question, String answer, String status, String details, String note) {
    }

    /** personal: what is written in the "Full name & nationality" part (dates as YYYY-MM-DD). */
    public record Result(String fullName, String sex, String signedDate, Map<String, String> personal,
                         List<Answer> answers, List<String> warnings) {
    }

    /** The handwritten lines of the personal part of the form (same names as in the React form). */
    static final List<String> PERSONAL_FIELDS = List.of("fullName", "dateOfBirth", "nationality", "roomNumber", "telephone",
            "homeAddress", "arrivalDate", "departureDate", "travelCompany", "tourGuideTelephone");
    private static final List<String> DATE_FIELDS = List.of("dateOfBirth", "arrivalDate", "departureDate");

    private final GeminiClient gemini;
    private final ObjectMapper json;

    public IntakeScanService(GeminiClient gemini, ObjectMapper json) {
        this.gemini = gemini;
        this.json = json;
    }

    public boolean isConfigured() {
        return gemini.isConfigured();
    }

    public Result scan(byte[] file, String language, List<Question> questions, LocalDate today) {
        return scan(file == null ? List.of() : List.of(file), language, questions, today);
    }

    /** One form, photographed or scanned as several files (pages / photos, in order). */
    public Result scan(List<byte[]> files, String language, List<Question> questions, LocalDate today) {
        List<byte[]> pages = files == null ? List.of() : files.stream().filter(f -> f != null && f.length > 0).toList();
        if (pages.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Choose a PDF, JPG or PNG file of the completed form.");
        }
        if (pages.size() > MAX_FILES) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "At most " + MAX_FILES + " photos or files per form.");
        }
        List<GeminiClient.Attachment> attachments = new ArrayList<>();
        long total = 0;
        for (byte[] file : pages) {
            if (file.length > MAX_BYTES) {
                throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "A file is larger than 10 MB. Scan with a lower resolution.");
            }
            String mime = mimeOf(file);
            if (mime == null) {
                throw new ResponseStatusException(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "Only PDF, JPG and PNG files can be scanned.");
            }
            total += file.length;
            attachments.add(new GeminiClient.Attachment(file, mime));
        }
        if (total > MAX_TOTAL_BYTES) {
            throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE,
                    "The files together are larger than 14 MB. Use fewer photos or a lower resolution.");
        }
        if (!Languages.isKnown(language)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unknown form language.");
        }
        if (questions == null || questions.isEmpty() || questions.size() > 60) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "The questions of the form are missing.");
        }

        JsonNode answer;
        try {
            answer = json.readTree(gemini.generateJson(prompt(language, questions, attachments.size()), attachments));
        } catch (ResponseStatusException e) {
            throw e;
        } catch (RuntimeException e) { // not JSON
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                    "The AI answer could not be read. Scan again or enter the answers by hand.");
        }
        return normalise(answer, questions, today);
    }

    /** The file type from its first bytes (the browser's type can be wrong). */
    static String mimeOf(byte[] f) {
        if (f.length >= 4 && f[0] == '%' && f[1] == 'P' && f[2] == 'D' && f[3] == 'F') return "application/pdf";
        if (f.length >= 3 && (f[0] & 0xFF) == 0xFF && (f[1] & 0xFF) == 0xD8 && (f[2] & 0xFF) == 0xFF) return "image/jpeg";
        if (f.length >= 4 && (f[0] & 0xFF) == 0x89 && f[1] == 'P' && f[2] == 'N' && f[3] == 'G') return "image/png";
        return null;
    }

    static String prompt(String language, List<Question> questions) {
        return prompt(language, questions, 1);
    }

    static String prompt(String language, List<Question> questions, int files) {
        StringBuilder list = new StringBuilder();
        for (Question q : questions) {
            list.append(q.number()).append(": ").append(q.text());
            if (q.english() != null && !q.english().isBlank() && !q.english().equals(q.text())) {
                list.append("  (English: ").append(q.english()).append(')');
            }
            list.append('\n');
        }
        String pages = files <= 1 ? "" : """
                You get %d images/files: they are the pages or photos of ONE form, in order. Some questions may be on
                one photo and others on the next one. If the same question is on two photos, use the clearer photo;
                if the two photos show different marks for it, report the boxes as "unclear".
                """.formatted(files);
        return pages + """
                You read a scanned or photographed, printed patient intake form of a clinic. The form is in %1$s.
                Next to each numbered question the patient ticks YES or NO; some questions have a line
                "if yes, please specify" for handwritten details. The questions are:
                %2$s
                Read ONLY what is on the page. For EVERY question look at its two boxes separately, row by row
                (the boxes are on the same line as the question text, to the right):
                - "yesBox" and "noBox": "marked" (one tick, one cross, filled or circled), "empty" (nothing in the box),
                  "scribbled" (the box is scribbled over / blacked out with many lines: the patient CANCELLED this box
                  and usually ticked the other one) or "unclear" (mark between the boxes, smudge, or you are not sure).
                  Look closely: a scribbled box is covered by dense zig-zag lines, a marked box has one tick or cross.
                - Many questions have BOTH boxes empty or BOTH boxes marked – report exactly what you see,
                  never what the answer probably is. Do not assume "no" for an empty row.
                - "note": short reason in English when a box is unclear, otherwise null.
                - "details": the handwritten text for that question, copied exactly in its original language and script;
                  null when nothing is written. Write [?] for words you cannot read.
                - Read the handwritten lines of the personal part at the top into "personal": full name, date of birth,
                  nationality (in English, e.g. "Egyptian"), room number, telephone, home address, date of arrival,
                  date of departure, travel company, tour guide telephone. Copy names and text exactly as written.
                  Telephone numbers: digits only, keep a leading + or 0.
                - Handwritten dates are DAY-MONTH-YEAR (e.g. 2-12-2026 is 2 December 2026): write them as YYYY-MM-DD.
                - Also read the ticked sex (male / female).
                - "signedDate": ONLY a date handwritten on the "Date" line next to the patient's signature at the END of
                  the form (YYYY-MM-DD). If that line is empty, use null. Never copy another date (birth, arrival) there.
                - Use null for anything missing or unreadable.
                - "isIntakeForm": false if the page is not this kind of form.
                - Do not add medical advice, diagnoses or interpretations.
                Answer with JSON only, one entry for every question number:
                {"personal": {"fullName": null, "dateOfBirth": null, "nationality": null, "roomNumber": null,
                  "telephone": null, "homeAddress": null, "arrivalDate": null, "departureDate": null,
                  "travelCompany": null, "tourGuideTelephone": null},
                 "sex": null, "signedDate": null, "isIntakeForm": true,
                 "answers": [{"question": 1, "yesBox": "empty", "noBox": "marked", "details": null, "note": null}]}
                """.formatted(Languages.name(language), list);
    }

    /** Checks the AI answer and applies the safety rules; the nurse sees every problem highlighted. */
    static Result normalise(JsonNode ai, List<Question> questions, LocalDate today) {
        Map<Integer, JsonNode> byNumber = new HashMap<>();
        for (JsonNode a : ai.path("answers")) byNumber.putIfAbsent(a.path("question").asInt(-1), a);

        List<Answer> answers = new ArrayList<>();
        for (Question q : questions) {
            JsonNode a = byNumber.get(q.number());
            if (a == null) {
                answers.add(new Answer(q.number(), null, "empty", null, "Not found on the scan."));
                continue;
            }
            String details = text(a.path("details"));
            String note = text(a.path("note"));
            String value;
            String status;
            if (a.has("yesBox") || a.has("noBox")) {
                // The AI only says what it sees in each box; the answer is decided here with fixed rules
                String yes = box(a.path("yesBox"));
                String no = box(a.path("noBox"));
                if ("marked".equals(yes) && "empty".equals(no)) {
                    value = "YES";
                    status = "clear";
                } else if ("marked".equals(no) && "empty".equals(yes)) {
                    value = "NO";
                    status = "clear";
                } else if ("empty".equals(yes) && "empty".equals(no)) {
                    value = null;
                    status = "empty";
                } else if ("scribbled".equals(yes) && "marked".equals(no) || "scribbled".equals(no) && "marked".equals(yes)) {
                    // corrected on the paper: the scribbled box is cancelled, the ticked one counts – the nurse confirms
                    value = "marked".equals(yes) ? "YES" : "NO";
                    status = "unclear";
                    note = "Corrected on the form: " + ("YES".equals(value) ? "NO" : "YES") + " is scribbled out, "
                            + value + " is ticked.";
                } else if ("marked".equals(yes) && "marked".equals(no)) {
                    value = null;
                    status = "unclear";
                    note = "Both boxes are marked.";
                } else {
                    value = "marked".equals(yes) ? "YES" : "marked".equals(no) ? "NO" : null;
                    status = "unclear";
                    if (note == null) note = "A mark is unclear.";
                }
            } else {
                value = text(a.path("answer")) == null ? null : text(a.path("answer")).toUpperCase();
                if (!"YES".equals(value) && !"NO".equals(value)) value = null;
                status = text(a.path("status")) == null ? "" : text(a.path("status")).toLowerCase();
                if (value == null) {
                    status = "unclear".equals(status) ? "unclear" : "empty";
                } else if (!"clear".equals(status)) {
                    status = "unclear";
                }
            }
            if (details != null && "NO".equals(value)) {
                status = "unclear";
                note = "Details are written but NO is ticked.";
            }
            if (details != null && details.contains("[?]") && "clear".equals(status)) {
                status = "unclear";
                note = "Part of the handwriting could not be read.";
            }
            if ("empty".equals(status) && note == null) note = "No answer ticked.";
            answers.add(new Answer(q.number(), value, status, details, note));
        }

        List<String> warnings = new ArrayList<>();
        if (!ai.path("isIntakeForm").asBoolean(true)) {
            warnings.add("This does not look like the clinic's intake form – check that the right file was chosen.");
        }
        String signed = text(ai.path("signedDate"));
        if (signed != null) {
            try {
                LocalDate date = LocalDate.parse(signed);
                if (date.isAfter(today)) {
                    warnings.add("The date next to the signature (" + signed + ") is in the future – check it.");
                    signed = null;
                } else if (date.isBefore(today.minusYears(1))) {
                    // a form is filled in during the stay: an old date was misread (or is the date of birth)
                    warnings.add("The date read next to the signature (" + signed + ") is more than a year ago – it was not used.");
                    signed = null;
                }
            } catch (DateTimeParseException e) {
                signed = null;
            }
        }
        long toCheck = answers.stream().filter(a -> !"clear".equals(a.status())).count();
        if (toCheck > 0) warnings.add(toCheck + " answer(s) are highlighted – compare them with the scan.");

        Map<String, String> personal = new LinkedHashMap<>();
        for (String field : PERSONAL_FIELDS) {
            String value = text(ai.path("personal").path(field));
            if (value == null && "fullName".equals(field)) value = text(ai.path("fullName")); // older answer shape
            if (value != null && DATE_FIELDS.contains(field)) value = isoDate(value);
            personal.put(field, value);
        }
        String born = personal.get("dateOfBirth");
        if (born != null && LocalDate.parse(born).isAfter(today)) {
            warnings.add("The date of birth on the form (" + born + ") is in the future – check it.");
            personal.put("dateOfBirth", null);
        }

        String sex = text(ai.path("sex"));
        sex = "male".equalsIgnoreCase(sex) ? "male" : "female".equalsIgnoreCase(sex) ? "female" : null;
        return new Result(personal.get("fullName"), sex, signed, personal, answers, warnings);
    }

    /** YYYY-MM-DD, or null when the AI's date is not a real date. */
    private static String isoDate(String value) {
        try {
            return LocalDate.parse(value).toString();
        } catch (DateTimeParseException e) {
            return null;
        }
    }

    /** "marked" / "empty" / "unclear" (anything else counts as unclear). */
    private static String box(JsonNode node) {
        String value = text(node);
        value = value == null ? "" : value.toLowerCase().replace("crossed_out", "scribbled").replace("crossed out", "scribbled");
        return value.equals("marked") || value.equals("empty") || value.equals("scribbled") ? value : "unclear";
    }

    private static String text(JsonNode node) {
        if (node == null || node.isMissingNode() || node.isNull()) return null;
        String value = node.asString("").trim();
        return value.isEmpty() || "null".equalsIgnoreCase(value) ? null : value;
    }
}
