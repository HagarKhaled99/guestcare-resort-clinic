package com.resortclinic.backend.ai;

import java.io.IOException;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

/**
 * AI helpers for the staff (owner: Hagar). The API keys never leave the server.
 *   GET  /api/ai/status                 which AI features are set up
 *   POST /api/interpreter/translate     {"text": "...", "from": "ar", "to": "ru"} -> translation + back-translation
 *   POST /api/intake-scans              multipart: file (PDF/JPG/PNG, one or more: pages / photos of one form),
 *                                       language, questions (JSON) -> suggestions only
 * Nothing is stored: no recordings, no scans, no conversations.
 */
@RestController
public class AiController {

    public record TranslateRequest(@NotBlank @Size(max = 2000, message = "The message is too long (2000 characters at most).") String text,
                                   @NotBlank String from, @NotBlank String to) {
    }

    private final TranslationService translation;
    private final IntakeScanService scanner;
    private final ObjectMapper json;

    public AiController(TranslationService translation, IntakeScanService scanner, ObjectMapper json) {
        this.translation = translation;
        this.scanner = scanner;
        this.json = json;
    }

    @GetMapping("/api/ai/status")
    @PreAuthorize("hasAnyRole('DOCTOR','NURSE')")
    public Map<String, Object> status() {
        String provider = translation.provider();
        return Map.of("scan", scanner.isConfigured(), "interpreter", provider != null,
                "translator", provider == null ? "none" : provider);
    }

    @PostMapping("/api/interpreter/translate")
    @PreAuthorize("hasAnyRole('DOCTOR','NURSE')")
    public TranslationService.Result translate(@Valid @RequestBody TranslateRequest r) {
        return translation.translate(r.text(), r.from(), r.to());
    }

    @PostMapping(value = "/api/intake-scans", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasAnyRole('DOCTOR','NURSE')")
    public IntakeScanService.Result scan(@RequestParam("file") List<MultipartFile> files,
                                         @RequestParam("language") String language,
                                         @RequestParam("questions") String questions) throws IOException {
        List<IntakeScanService.Question> list;
        try {
            list = json.readValue(questions, new TypeReference<List<IntakeScanService.Question>>() { });
        } catch (RuntimeException e) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "The questions of the form are missing.");
        }
        List<byte[]> pages = new java.util.ArrayList<>();
        for (MultipartFile file : files) pages.add(file.getBytes());
        return scanner.scan(pages, language, list, LocalDate.now());
    }
}
