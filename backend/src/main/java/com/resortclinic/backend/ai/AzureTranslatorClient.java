package com.resortclinic.backend.ai;

import java.util.List;
import java.util.Map;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.HttpStatusCodeException;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.server.ResponseStatusException;

import tools.jackson.databind.ObjectMapper;

/**
 * Azure Translator (free tier F0: 2 million characters a month; text is not stored by Microsoft).
 * Optional: AZURE_TRANSLATOR_KEY and AZURE_TRANSLATOR_REGION in backend/.env. Without them the interpreter uses Gemini.
 */
@Component
public class AzureTranslatorClient {

    private final RestClient http;
    private final ObjectMapper json;
    private final String key;
    private final String region;
    private final String endpoint;

    @Autowired
    public AzureTranslatorClient(ObjectMapper json,
                                 @Value("${AZURE_TRANSLATOR_KEY:}") String key,
                                 @Value("${AZURE_TRANSLATOR_REGION:}") String region,
                                 @Value("${AZURE_TRANSLATOR_ENDPOINT:https://api.cognitive.microsofttranslator.com}") String endpoint) {
        this(RestClient.builder().requestFactory(GeminiClient.requestFactory(java.time.Duration.ofSeconds(30))), json, key, region, endpoint);
    }

    AzureTranslatorClient(RestClient.Builder builder, ObjectMapper json, String key, String region, String endpoint) {
        this.http = builder.build();
        this.json = json;
        this.key = key == null ? "" : key.trim();
        this.region = region == null ? "" : region.trim();
        this.endpoint = endpoint.replaceAll("/+$", "");
    }

    public boolean isConfigured() {
        return !key.isEmpty();
    }

    /** from / to are Azure language codes, e.g. "ar", "ru", "zh-Hans". */
    public String translate(String text, String from, String to) {
        try {
            var request = http.post()
                    .uri(endpoint + "/translate?api-version=3.0&from={from}&to={to}", from, to)
                    .header("Ocp-Apim-Subscription-Key", key)
                    .contentType(MediaType.APPLICATION_JSON);
            if (!region.isEmpty()) request = request.header("Ocp-Apim-Subscription-Region", region);
            String response = request.body(json.writeValueAsString(List.of(Map.of("Text", text))))
                    .retrieve().body(String.class);
            String translated = json.readTree(response).path(0).path("translations").path(0).path("text").asString("");
            if (translated.isBlank()) {
                throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "The translator gave no answer. Please try again.");
            }
            return translated;
        } catch (HttpStatusCodeException e) {
            int code = e.getStatusCode().value();
            if (code == 401 || code == 403) {
                throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,
                        "Azure Translator refused the request: the key or region is wrong, or the free monthly quota is used up.");
            }
            if (code == 429) {
                throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,
                        "Too many translations at once – wait a few seconds and try again.");
            }
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "The translator is not available right now (" + code + ").");
        } catch (ResourceAccessException e) {
            throw new ResponseStatusException(HttpStatus.GATEWAY_TIMEOUT, "The translator did not answer in time. Please try again.");
        }
    }
}
