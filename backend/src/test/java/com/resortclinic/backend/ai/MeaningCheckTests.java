package com.resortclinic.backend.ai;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

/** Sila error handling: a lost negation or a changed medicine name is shown to the doctor. */
class MeaningCheckTests {

    @Test
    void aLostNegationIsFound() {
        // "I do not have diabetes" -> back-translation lost the "not"
        assertThat(MeaningCheck.check("I do not have diabetes", "en", "de", "Ich habe Diabetes", "I have diabetes"))
                .singleElement().asString().contains("negation");
        assertThat(MeaningCheck.check("I do not have diabetes", "en", "de", "Ich habe keinen Diabetes", "I do not have diabetes"))
                .isEmpty();
        // Arabic original, the back-translation is Arabic too
        assertThat(MeaningCheck.check("ليس عندي سكري", "ar", "en", "I have diabetes", "عندي سكري")).isNotEmpty();
        assertThat(MeaningCheck.negative("У меня нет аллергии", "ru")).isTrue();
    }

    @Test
    void aMedicineNameMustStayTheSame() {
        assertThat(MeaningCheck.check("I am allergic to amoxicillin", "en", "it", "Sono allergico all'amoxicillina",
                "I am allergic to amoxicillin")).isEmpty(); // Italian spelling is fine
        assertThat(MeaningCheck.check("I am allergic to amoxicillin", "en", "it", "Sono allergico alla penicillina",
                "I am allergic to penicillin")).singleElement().asString().contains("amoxicillin");
        assertThat(MeaningCheck.check("Take paracetamol 500 mg", "en", "de", "Nehmen Sie paracetamol 500 mg",
                "Take paracetamol 500 mg")).isEmpty();
        // Russian target: checked in the back-translation
        assertThat(MeaningCheck.check("Take ibuprofen", "en", "ru", "Принимайте ибупрофен", "Take ibuprofen")).isEmpty();
    }

    @Test
    void thePromptForbidsAddingOrGuessing() {
        String prompt = TranslationService.prompt("I do not have diabetes", "en", "ar");
        assertThat(prompt).contains("negation", "do NOT complete", "Never add a diagnosis");
    }
}
