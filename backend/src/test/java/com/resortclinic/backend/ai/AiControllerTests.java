package com.resortclinic.backend.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import com.resortclinic.backend.support.TestTokens;

/** Interpreter and intake scanner endpoints with the AI services faked (no key, no quota used). */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestTokens.class)
class AiControllerTests {

    private static final byte[] PNG = {(byte) 0x89, 'P', 'N', 'G', 13, 10, 26, 10, 0, 0};
    private static final String QUESTIONS = """
            [{"number":1,"text":"Haben Sie Allergien?","english":"Do you have allergies?"},
             {"number":2,"text":"Rauchen Sie?","english":"Do you smoke?"},
             {"number":3,"text":"Nehmen Sie Medikamente?","english":"Do you take medicines?"},
             {"number":4,"text":"Sind Sie schwanger?","english":"Are you pregnant?"}]""";

    @Autowired private MockMvc mockMvc;
    @Autowired private TestTokens tokens;
    @MockitoBean private GeminiClient gemini;
    @MockitoBean private AzureTranslatorClient azure;

    @BeforeEach
    void geminiOnAzureOff() {
        when(gemini.isConfigured()).thenReturn(true);
        when(azure.isConfigured()).thenReturn(false);
    }

    private ResultActions translate(String token, String body) throws Exception {
        return mockMvc.perform(post("/api/interpreter/translate").header("Authorization", token)
                .contentType(MediaType.APPLICATION_JSON).content(body));
    }

    private ResultActions scan(byte[] file) throws Exception {
        return mockMvc.perform(multipart("/api/intake-scans")
                .file(new MockMultipartFile("file", "form.png", "image/png", file))
                .param("language", "de").param("questions", QUESTIONS)
                .header("Authorization", tokens.nurse()));
    }

    @Test
    void statusTellsWhichFeaturesAreSetUp() throws Exception {
        mockMvc.perform(get("/api/ai/status").header("Authorization", tokens.doctor()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.scan").value(true))
                .andExpect(jsonPath("$.interpreter").value(true))
                .andExpect(jsonPath("$.translator").value("gemini"));
    }

    @Test
    void theDoctorGetsTranslationBackTranslationAndANumberWarning() throws Exception {
        when(gemini.generateQuickJson(anyString()))
                .thenReturn("{\"translation\":\"Примите 50 мг\",\"backTranslation\":\"Take 50 mg\"}");
        translate(tokens.doctor(), "{\"text\":\"Take 500 mg\",\"from\":\"en\",\"to\":\"ru\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.translation").value("Примите 50 мг"))
                .andExpect(jsonPath("$.backTranslation").value("Take 50 mg"))
                .andExpect(jsonPath("$.provider").value("gemini"))
                .andExpect(jsonPath("$.warnings[0]").value(org.hamcrest.Matchers.containsString("Check the numbers")));
    }

    @Test
    void azureIsUsedWhenItIsSetUp() throws Exception {
        when(azure.isConfigured()).thenReturn(true);
        when(azure.translate("Wie geht es Ihnen?", "de", "ar")).thenReturn("كيف حالك؟");
        when(azure.translate("كيف حالك؟", "ar", "de")).thenReturn("Wie geht es dir?");
        translate(tokens.nurse(), "{\"text\":\"Wie geht es Ihnen?\",\"from\":\"de\",\"to\":\"ar\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.translation").value("كيف حالك؟"))
                .andExpect(jsonPath("$.backTranslation").value("Wie geht es dir?"))
                .andExpect(jsonPath("$.provider").value("azure"))
                .andExpect(jsonPath("$.warnings.length()").value(0));
        verify(gemini, never()).generateQuickJson(anyString());
    }

    @Test
    void noKeyGivesAClearSetUpMessage() throws Exception {
        when(gemini.isConfigured()).thenReturn(false);
        translate(tokens.doctor(), "{\"text\":\"Hello\",\"from\":\"en\",\"to\":\"de\"}")
                .andExpect(status().isServiceUnavailable())
                .andExpect(status().reason(org.hamcrest.Matchers.containsString("GEMINI_API_KEY")));
    }

    @Test
    void unknownLanguagesAndEmptyTextAreRefused() throws Exception {
        translate(tokens.doctor(), "{\"text\":\"Hello\",\"from\":\"en\",\"to\":\"xx\"}").andExpect(status().isBadRequest());
        translate(tokens.doctor(), "{\"text\":\" \",\"from\":\"en\",\"to\":\"de\"}").andExpect(status().isBadRequest());
    }

    @Test
    void patientsCannotUseTheStaffAiTools() throws Exception {
        translate(tokens.bearer("sr-214", "Anna Müller", com.resortclinic.backend.user.Role.PATIENT), "{\"text\":\"Hello\",\"from\":\"en\",\"to\":\"de\"}").andExpect(status().isForbidden());
        mockMvc.perform(get("/api/ai/status")).andExpect(status().isUnauthorized());
    }

    @Test
    void theScanGivesSuggestionsAndNeverTurnsAMissingAnswerIntoNo() throws Exception {
        when(gemini.generateJson(anyString(), anyList())).thenReturn("""
                {"fullName":"Anna Müller","sex":"female","signedDate":"2026-12-01","isIntakeForm":true,
                 "answers":[
                   {"question":1,"answer":"YES","status":"clear","details":"Penicillin","note":null},
                   {"question":2,"answer":"NO","status":"clear","details":"10 a day","note":null},
                   {"question":3,"answer":null,"status":"clear","details":null,"note":null}
                 ]}""");
        scan(PNG)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.fullName").value("Anna Müller"))
                .andExpect(jsonPath("$.signedDate").value("2026-12-01"))
                .andExpect(jsonPath("$.answers.length()").value(4))
                .andExpect(jsonPath("$.answers[0].answer").value("YES"))
                .andExpect(jsonPath("$.answers[0].status").value("clear"))
                .andExpect(jsonPath("$.answers[0].details").value("Penicillin"))
                // details written although NO is ticked -> must be checked
                .andExpect(jsonPath("$.answers[1].status").value("unclear"))
                // nothing ticked -> empty, NOT "NO"
                .andExpect(jsonPath("$.answers[2].answer").doesNotExist())
                .andExpect(jsonPath("$.answers[2].status").value("empty"))
                // missing in the AI answer -> empty
                .andExpect(jsonPath("$.answers[3].status").value("empty"))
                .andExpect(jsonPath("$.warnings[0]").value(org.hamcrest.Matchers.containsString("3 answer(s) are highlighted")));
    }

    @Test
    void theAnswerIsDecidedFromTheBoxesNotGuessedByTheAi() throws Exception {
        when(gemini.generateJson(anyString(), anyList())).thenReturn("""
                {"fullName":null,"sex":null,"signedDate":null,"isIntakeForm":true,
                 "answers":[
                   {"question":1,"yesBox":"empty","noBox":"empty","details":null,"note":null},
                   {"question":2,"yesBox":"marked","noBox":"marked","details":null,"note":null},
                   {"question":3,"yesBox":"empty","noBox":"marked","details":null,"note":null},
                   {"question":4,"yesBox":"unclear","noBox":"marked","details":null,"note":"smudge"}
                 ]}""");
        scan(PNG)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.answers[0].answer").doesNotExist())     // both empty -> no answer
                .andExpect(jsonPath("$.answers[0].status").value("empty"))
                .andExpect(jsonPath("$.answers[1].answer").doesNotExist())     // both marked -> nurse decides
                .andExpect(jsonPath("$.answers[1].status").value("unclear"))
                .andExpect(jsonPath("$.answers[1].note").value("Both boxes are marked."))
                .andExpect(jsonPath("$.answers[2].answer").value("NO"))
                .andExpect(jsonPath("$.answers[2].status").value("clear"))
                .andExpect(jsonPath("$.answers[3].answer").value("NO"))       // best guess, but highlighted
                .andExpect(jsonPath("$.answers[3].status").value("unclear"));
    }

    @Test
    void onlyPdfJpgAndPngAreAccepted() throws Exception {
        scan("hello, this is text".getBytes()).andExpect(status().isUnsupportedMediaType());
        verify(gemini, never()).generateJson(anyString(), anyList());
    }

    @Test
    void aBrokenAiAnswerAsksToScanAgain() throws Exception {
        when(gemini.generateJson(anyString(), anyList())).thenReturn("this is not json");
        scan(PNG).andExpect(status().isBadGateway())
                .andExpect(status().reason(org.hamcrest.Matchers.containsString("Scan again")));
    }

    @Test
    void severalPhotosOfOneFormAreReadTogether() throws Exception {
        byte[] jpg = {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xE0, 0, 0};
        when(gemini.generateJson(anyString(), anyList())).thenReturn("""
                {"fullName":null,"sex":null,"signedDate":null,"isIntakeForm":true,
                 "answers":[{"question":1,"yesBox":"empty","noBox":"marked"},{"question":4,"yesBox":"marked","noBox":"empty"}]}""");
        mockMvc.perform(multipart("/api/intake-scans")
                        .file(new MockMultipartFile("file", "page1.png", "image/png", PNG))
                        .file(new MockMultipartFile("file", "page2.jpg", "image/jpeg", jpg))
                        .param("language", "de").param("questions", QUESTIONS)
                        .header("Authorization", tokens.nurse()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.answers[0].answer").value("NO"))
                .andExpect(jsonPath("$.answers[3].answer").value("YES"));

        @SuppressWarnings("unchecked")
        org.mockito.ArgumentCaptor<List<GeminiClient.Attachment>> sent = org.mockito.ArgumentCaptor.forClass(List.class);
        org.mockito.ArgumentCaptor<String> prompt = org.mockito.ArgumentCaptor.forClass(String.class);
        verify(gemini).generateJson(prompt.capture(), sent.capture());
        assertThat(sent.getValue()).extracting(GeminiClient.Attachment::mimeType).containsExactly("image/png", "image/jpeg");
        assertThat(prompt.getValue()).contains("2 images/files").contains("ONE form");
    }

    @Test
    void tooManyPhotosAreRefused() throws Exception {
        var request = multipart("/api/intake-scans");
        for (int i = 0; i < 7; i++) request.file(new MockMultipartFile("file", "p" + i + ".png", "image/png", PNG));
        mockMvc.perform(request.param("language", "de").param("questions", QUESTIONS).header("Authorization", tokens.nurse()))
                .andExpect(status().isBadRequest())
                .andExpect(status().reason(org.hamcrest.Matchers.containsString("At most 6")));
        verify(gemini, never()).generateJson(anyString(), anyList());
    }

    @Test
    void thePersonalPartOfTheFormIsRead() throws Exception {
        when(gemini.generateJson(anyString(), anyList())).thenReturn("""
                {"personal":{"fullName":"Salma Mohamed Abuhagar","dateOfBirth":"2006-06-26","nationality":"Egyptian",
                  "roomNumber":"119","telephone":"01112463151","homeAddress":null,"arrivalDate":"2026-12-02",
                  "departureDate":"31-12-2026","travelCompany":"Gobb","tourGuideTelephone":null},
                 "sex":"female","signedDate":"2026-12-02","isIntakeForm":true,
                 "answers":[{"question":1,"yesBox":"empty","noBox":"marked"}]}""");
        scan(PNG)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.fullName").value("Salma Mohamed Abuhagar"))
                .andExpect(jsonPath("$.personal.dateOfBirth").value("2006-06-26"))
                .andExpect(jsonPath("$.personal.roomNumber").value("119"))
                .andExpect(jsonPath("$.personal.telephone").value("01112463151"))
                .andExpect(jsonPath("$.personal.arrivalDate").value("2026-12-02"))
                .andExpect(jsonPath("$.personal.departureDate").doesNotExist()) // not a YYYY-MM-DD date -> left for the nurse
                .andExpect(jsonPath("$.personal.travelCompany").value("Gobb"))
                .andExpect(jsonPath("$.sex").value("female"));
    }

    @Test
    void aBoxScribbledOutOnPaperCountsAsACorrection() throws Exception {
        when(gemini.generateJson(anyString(), anyList())).thenReturn("""
                {"sex":null,"signedDate":"2002-12-02","isIntakeForm":true,
                 "answers":[
                   {"question":1,"yesBox":"scribbled","noBox":"marked"},
                   {"question":2,"yesBox":"marked","noBox":"crossed_out"},
                   {"question":3,"yesBox":"scribbled","noBox":"empty"}
                 ]}""");
        scan(PNG)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.answers[0].answer").value("NO"))
                .andExpect(jsonPath("$.answers[0].status").value("unclear"))
                .andExpect(jsonPath("$.answers[0].note").value("Corrected on the form: YES is scribbled out, NO is ticked."))
                .andExpect(jsonPath("$.answers[1].answer").value("YES"))
                .andExpect(jsonPath("$.answers[2].answer").doesNotExist())      // cancelled and nothing else ticked
                .andExpect(jsonPath("$.signedDate").doesNotExist())             // 2002: misread, not used
                .andExpect(jsonPath("$.warnings[0]").value(org.hamcrest.Matchers.containsString("more than a year ago")));
    }
}
