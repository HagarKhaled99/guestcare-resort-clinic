package com.resortclinic.backend.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;
import org.springframework.web.server.ResponseStatusException;

import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

/** The two AI clients against a fake HTTP server: request format, answers, quota and errors. No real API is called. */
class AiClientsTests {

    private final ObjectMapper json = JsonMapper.builder().build();

    private static String geminiAnswer(String text) {
        return "{\"candidates\":[{\"content\":{\"parts\":[{\"text\":" + JsonMapper.builder().build().writeValueAsString(text) + "}]}}]}";
    }

    @Test
    void geminiSendsTheKeyInAHeaderAndReturnsTheJsonText() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        server.expect(requestTo(GeminiClient.BASE_URL + "main-model:generateContent"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header("x-goog-api-key", "test-key"))
                .andExpect(content().string(org.hamcrest.Matchers.containsString("\"mime_type\":\"image/png\"")))
                .andExpect(content().string(org.hamcrest.Matchers.containsString("\"responseMimeType\":\"application/json\"")))
                .andRespond(withSuccess(geminiAnswer("```json\n{\"ok\":true}\n```"), MediaType.APPLICATION_JSON));

        GeminiClient gemini = new GeminiClient(builder, json, "test-key", "main-model", "lite-model");
        assertThat(gemini.generateJson("Read the form", new byte[] {1, 2, 3}, "image/png")).isEqualTo("{\"ok\":true}");
        server.verify();
    }

    @Test
    void geminiUsesTheFallbackModelWhenTheFreeQuotaIsUsedUp() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        server.expect(requestTo(GeminiClient.BASE_URL + "main-model:generateContent"))
                .andRespond(withStatus(HttpStatus.TOO_MANY_REQUESTS));
        server.expect(requestTo(GeminiClient.BASE_URL + "lite-model:generateContent"))
                .andRespond(withSuccess(geminiAnswer("{\"translation\":\"Привет\"}"), MediaType.APPLICATION_JSON));

        GeminiClient gemini = new GeminiClient(builder, json, "test-key", "main-model", "lite-model");
        assertThat(gemini.generateJson("Translate", null, null)).contains("Привет");
        server.verify();
    }

    @Test
    void geminiReportsAUsedUpQuotaWhenEveryModelSays429() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        server.expect(requestTo(GeminiClient.BASE_URL + "main-model:generateContent")).andRespond(withStatus(HttpStatus.TOO_MANY_REQUESTS));
        server.expect(requestTo(GeminiClient.BASE_URL + "lite-model:generateContent")).andRespond(withStatus(HttpStatus.TOO_MANY_REQUESTS));

        GeminiClient gemini = new GeminiClient(builder, json, "test-key", "main-model", "lite-model");
        assertThatThrownBy(() -> gemini.generateJson("x", null, null))
                .isInstanceOfSatisfying(ResponseStatusException.class, e -> {
                    assertThat(e.getStatusCode().value()).isEqualTo(429);
                    assertThat(e.getReason()).contains("free AI quota is used up");
                });
    }

    @Test
    void geminiWithoutAKeyExplainsHowToSetItUp() {
        GeminiClient gemini = new GeminiClient(RestClient.builder(), json, "", "main-model", "lite-model");
        assertThat(gemini.isConfigured()).isFalse();
        assertThatThrownBy(() -> gemini.generateJson("x", null, null))
                .isInstanceOfSatisfying(ResponseStatusException.class, e -> {
                    assertThat(e.getStatusCode().value()).isEqualTo(503);
                    assertThat(e.getReason()).contains("GEMINI_API_KEY");
                });
    }

    @Test
    void geminiReportsAWrongKey() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        server.expect(requestTo(GeminiClient.BASE_URL + "main-model:generateContent"))
                .andRespond(withStatus(HttpStatus.BAD_REQUEST).body("{\"error\":{\"details\":[{\"reason\":\"API_KEY_INVALID\"}]}}"));
        GeminiClient gemini = new GeminiClient(builder, json, "wrong", "main-model", "lite-model");
        assertThatThrownBy(() -> gemini.generateJson("x", null, null))
                .isInstanceOfSatisfying(ResponseStatusException.class, e -> assertThat(e.getReason()).contains("not valid"));
    }

    @Test
    void azureTranslatorSendsKeyRegionAndLanguages() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        server.expect(requestTo("https://translator.test/translate?api-version=3.0&from=ar&to=ru"))
                .andExpect(header("Ocp-Apim-Subscription-Key", "azure-key"))
                .andExpect(header("Ocp-Apim-Subscription-Region", "westeurope"))
                .andExpect(content().json("[{\"Text\":\"خذ قرصين\"}]"))
                .andRespond(withSuccess("[{\"translations\":[{\"text\":\"Примите две таблетки\",\"to\":\"ru\"}]}]", MediaType.APPLICATION_JSON));

        AzureTranslatorClient azure = new AzureTranslatorClient(builder, json, "azure-key", "westeurope", "https://translator.test/");
        assertThat(azure.translate("خذ قرصين", "ar", "ru")).isEqualTo("Примите две таблетки");
        server.verify();
    }

    @Test
    void azureQuotaOrWrongKeyGivesAClearMessage() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        server.expect(requestTo("https://translator.test/translate?api-version=3.0&from=en&to=de"))
                .andRespond(withStatus(HttpStatus.FORBIDDEN));
        AzureTranslatorClient azure = new AzureTranslatorClient(builder, json, "azure-key", "", "https://translator.test");
        assertThatThrownBy(() -> azure.translate("Hello", "en", "de"))
                .isInstanceOfSatisfying(ResponseStatusException.class, e -> assertThat(e.getReason()).contains("free monthly quota"));
    }

    @Test
    void numbersMustSurviveTheTranslation() {
        assertThat(NumberCheck.compare("Take 500 mg 2 times a day", "Примите 500 мг 2 раза в день")).isNull();
        assertThat(NumberCheck.compare("خذ ٥٠٠ ملغ مرتين", "Take 500 mg twice")).isNull();     // Arabic digits
        assertThat(NumberCheck.compare("Take 500 mg", "Nehmen Sie 50 mg")).contains("500").contains("50");
        assertThat(NumberCheck.compare("Temperature 38,5", "Temperatur 38.5")).isNull();
    }

    @Test
    void aBusyModelIsAskedAgainBeforeGivingUp() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        server.expect(requestTo(GeminiClient.BASE_URL + "main-model:generateContent")).andRespond(withStatus(HttpStatus.SERVICE_UNAVAILABLE));
        server.expect(requestTo(GeminiClient.BASE_URL + "main-model:generateContent")).andRespond(withSuccess(
                "{\"candidates\":[{\"content\":{\"parts\":[{\"text\":\"{\\\"ok\\\":true}\"}]}}]}", MediaType.APPLICATION_JSON));
        GeminiClient gemini = new GeminiClient(builder, json, "test-key", "main-model", "lite-model");
        gemini.retryDelayMs = 1;
        assertThat(gemini.generateJson("x", null, null)).isEqualTo("{\"ok\":true}");
        server.verify();
    }

    @Test
    void whenEveryModelStaysBusyTheMessageSaysTryAgainInAMinute() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        for (String model : new String[] {"main-model", "lite-model"}) {
            for (int i = 0; i <= GeminiClient.BUSY_RETRIES; i++) {
                server.expect(requestTo(GeminiClient.BASE_URL + model + ":generateContent")).andRespond(withStatus(HttpStatus.SERVICE_UNAVAILABLE));
            }
        }
        GeminiClient gemini = new GeminiClient(builder, json, "test-key", "main-model", "lite-model");
        gemini.retryDelayMs = 1;
        assertThatThrownBy(() -> gemini.generateJson("x", null, null))
                .isInstanceOfSatisfying(ResponseStatusException.class, e -> {
                    assertThat(e.getStatusCode().value()).isEqualTo(503);
                    assertThat(e.getReason()).contains("overloaded").contains("try again in a minute");
                });
        server.verify();
    }
}
