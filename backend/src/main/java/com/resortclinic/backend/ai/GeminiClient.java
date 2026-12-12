package com.resortclinic.backend.ai;

import java.net.http.HttpClient;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.HttpStatusCodeException;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.server.ResponseStatusException;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * Google Gemini (free tier of the Gemini API) for the intake-form scanner and, when Azure Translator is not set up,
 * for the interpreter. The key stays on the server: GEMINI_API_KEY in backend/.env or on Render.
 *
 * Free tier: Google may use the content to improve its products – use synthetic (made-up) patient data only.
 * Models: GEMINI_MODEL (default "gemini-flash-lite-latest": answers in about a second and has the most free requests)
 * and, when its free quota is used up, GEMINI_FALLBACK_MODEL (default "gemini-flash-latest": stronger but much
 * slower on the free tier – tested 2026-12-04: about 1 s against more than 90 s for one sentence).
 */
@Component
public class GeminiClient {

    static final String BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models/";

    private static final Logger log = LoggerFactory.getLogger(GeminiClient.class);
    /** Google's free tier is sometimes "overloaded" (503) for a few seconds: ask the same model again first. */
    static final int BUSY_RETRIES = 2;
    long retryDelayMs = 2000;

    private final RestClient http;   // scans: up to 2 minutes
    private final RestClient quick;  // interpreter: up to 30 seconds
    private final ObjectMapper json;
    private final String apiKey;
    private final List<String> models;

    @Autowired
    public GeminiClient(ObjectMapper json,
                        @Value("${GEMINI_API_KEY:}") String apiKey,
                        @Value("${GEMINI_MODEL:gemini-flash-lite-latest}") String model,
                        @Value("${GEMINI_FALLBACK_MODEL:gemini-flash-latest}") String fallbackModel) {
        this(RestClient.builder().requestFactory(requestFactory(Duration.ofSeconds(120))),
                RestClient.builder().requestFactory(requestFactory(Duration.ofSeconds(30))), json, apiKey, model, fallbackModel);
    }

    /** Used by the tests with a mock server. */
    GeminiClient(RestClient.Builder builder, ObjectMapper json, String apiKey, String model, String fallbackModel) {
        this(builder, builder, json, apiKey, model, fallbackModel);
    }

    private GeminiClient(RestClient.Builder slow, RestClient.Builder fast, ObjectMapper json, String apiKey,
                         String model, String fallbackModel) {
        this.http = slow.build();
        this.quick = fast.build();
        this.json = json;
        this.apiKey = apiKey == null ? "" : apiKey.trim();
        List<String> list = new ArrayList<>();
        for (String m : new String[] {model, fallbackModel}) {
            if (m != null && !m.isBlank() && !list.contains(m.trim())) list.add(m.trim());
        }
        this.models = List.copyOf(list);
    }

    static JdkClientHttpRequestFactory requestFactory(Duration readTimeout) {
        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(
                HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build());
        factory.setReadTimeout(readTimeout);
        return factory;
    }

    public boolean isConfigured() {
        return !apiKey.isEmpty() && !models.isEmpty();
    }

    /** A file sent with the prompt: an image (JPG / PNG) or a PDF. */
    public record Attachment(byte[] data, String mimeType) {
    }

    /**
     * Sends the prompt (and optionally one file: image or PDF) and returns the model's JSON answer as text.
     * Tries the fallback model when the first one is busy or its free quota is used up.
     */
    public String generateJson(String prompt, byte[] file, String mimeType) {
        return generateJson(prompt, file == null ? List.of() : List.of(new Attachment(file, mimeType)));
    }

    /** Same, with several files in one request (e.g. the pages / photos of one form, in order). */
    public String generateJson(String prompt, List<Attachment> files) {
        return generate(http, prompt, files);
    }

    /** Short text tasks (the interpreter): same as generateJson, but gives up sooner. */
    public String generateQuickJson(String prompt) {
        return generate(quick, prompt, List.of());
    }

    private String generate(RestClient client, String prompt, List<Attachment> files) {
        if (!isConfigured()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,
                    "The AI service is not set up yet: add GEMINI_API_KEY to backend/.env (see docs/AI-FEATURES.md).");
        }
        String body = json.writeValueAsString(requestBody(prompt, files));

        HttpStatusCodeException last = null;
        for (String model : models) {
          for (int attempt = 0; attempt <= BUSY_RETRIES; attempt++) {
            try {
                String response = client.post()
                        .uri(BASE_URL + model + ":generateContent")
                        .header("x-goog-api-key", apiKey)
                        .contentType(MediaType.APPLICATION_JSON)
                        .body(body)
                        .retrieve()
                        .body(String.class);
                return textOf(response);
            } catch (HttpStatusCodeException e) {
                int code = e.getStatusCode().value();
                String reason = e.getResponseBodyAsString();
                log.warn("Gemini {} answered {} (attempt {}): {}", model, code, attempt + 1,
                        reason.length() > 300 ? reason.substring(0, 300) : reason);
                last = e;
                if (code >= 500 && attempt < BUSY_RETRIES) { // busy for a moment: wait and ask the same model again
                    pause(retryDelayMs * (attempt + 1));
                    continue;
                }
                if (code == 429 || code == 404 || code >= 500) { // quota used up, model renamed or still busy: next model
                    break;
                }
                if (code == 400 && e.getResponseBodyAsString().contains("API_KEY_INVALID")
                        || code == 401 || code == 403) {
                    throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,
                            "The Gemini API key is not valid or not allowed – check GEMINI_API_KEY.");
                }
                throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                        "The AI service refused the request (" + code + "). Try another file or enter the answers by hand.");
            } catch (ResourceAccessException e) {
                log.warn("Gemini {} did not answer in time: {}", model, e.getMessage());
                throw new ResponseStatusException(HttpStatus.GATEWAY_TIMEOUT, files.isEmpty()
                        ? "The AI service did not answer in time. Please try again or type a shorter message."
                        : "The AI service did not answer in time. Try again or enter the answers by hand.");
            }
          }
        }
        if (last != null && last.getStatusCode().value() == 429) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,
                    "The free AI quota is used up for now. Try again in a minute (or tomorrow) or enter the answers by hand.");
        }
        throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,
                "Google's free AI is overloaded right now (this usually lasts a few minutes). Please try again in a minute.");
    }

    private static void pause(long ms) {
        try {
            Thread.sleep(ms);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    private static Map<String, Object> requestBody(String prompt, List<Attachment> files) {
        List<Map<String, Object>> parts = new ArrayList<>();
        for (Attachment f : files) {
            parts.add(Map.of("inline_data", Map.of("mime_type", f.mimeType(), "data", Base64.getEncoder().encodeToString(f.data()))));
        }
        parts.add(Map.of("text", prompt));
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("contents", List.of(Map.of("role", "user", "parts", parts)));
        body.put("generationConfig", Map.of("temperature", 0, "responseMimeType", "application/json"));
        return body;
    }

    /** The text of the first answer (without "thought" parts and without ```json fences). */
    private String textOf(String response) {
        JsonNode root = json.readTree(response == null ? "{}" : response);
        JsonNode parts = root.path("candidates").path(0).path("content").path("parts");
        StringBuilder text = new StringBuilder();
        for (JsonNode part : parts) {
            if (!part.path("thought").asBoolean(false) && part.has("text")) text.append(part.path("text").asString());
        }
        String result = text.toString().trim();
        if (result.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                    "The AI service gave no answer for this file. Try a clearer scan or enter the answers by hand.");
        }
        if (result.startsWith("```")) {
            result = result.replaceFirst("^```(?:json)?\\s*", "").replaceFirst("\\s*```$", "");
        }
        return result;
    }
}
