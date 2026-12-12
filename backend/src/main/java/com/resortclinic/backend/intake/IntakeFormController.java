package com.resortclinic.backend.intake;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import com.resortclinic.backend.intake.IntakeRules.Answer;
import com.resortclinic.backend.patient.PatientService;
import com.resortclinic.backend.user.CurrentUserService;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

/**
 *   POST /api/patients/{id}/intake-forms   nurse/doctor enter the ticked answers of the signed form
 *   GET  /api/patients/{id}/intake-forms   earlier forms of the patient
 * Every Yes/No is mandatory (TA comment 2); the answers update the patient record
 * (allergies, chronic diseases, current medicines) – link "Intake form -> Patient record".
 */
@RestController
public class IntakeFormController {

    public record SaveRequest(
            @NotBlank @Pattern(regexp = "en|ar|de|it|ru|pl") String language,
            @NotBlank @Pattern(regexp = "(?i)FEMALE|MALE") String sex,
            @NotNull LocalDate signedDate,
            @NotEmpty Map<Integer, Answer> answers) {
    }

    public record SavedDto(Long id, Long patientId, String language, LocalDate signedDate, LocalDateTime createdAt,
                           Map<Integer, Answer> answers, List<String> warnings, String suggestedClassification,
                           String allergies, String chronicDiseases, String currentMedicines,
                           boolean submittedByPatient, boolean verified) {
    }

    /** The patient's own form: no signature date (the paper form is signed at the clinic). */
    public record PatientSaveRequest(
            @NotBlank @Pattern(regexp = "en|ar|de|it|ru|pl") String language,
            @NotBlank @Pattern(regexp = "(?i)FEMALE|MALE") String sex,
            @NotEmpty Map<Integer, Answer> answers) {
    }

    private static final TypeReference<Map<Integer, Answer>> ANSWERS = new TypeReference<>() { };

    private final IntakeFormRepository forms;
    private final PatientService patients;
    private final CurrentUserService currentUser;
    private final ObjectMapper json;

    public IntakeFormController(IntakeFormRepository forms, PatientService patients,
                                CurrentUserService currentUser, ObjectMapper json) {
        this.forms = forms;
        this.patients = patients;
        this.currentUser = currentUser;
        this.json = json;
    }

    @PostMapping("/api/patients/{patientId}/intake-forms")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAnyRole('DOCTOR','NURSE')")
    @Transactional
    public SavedDto save(@PathVariable Long patientId, @Valid @RequestBody SaveRequest r,
                         @AuthenticationPrincipal Jwt jwt) {
        patients.get(patientId);
        Map<Integer, Answer> answers = r.answers();
        List<String> problems = IntakeRules.problems(answers, "FEMALE".equalsIgnoreCase(r.sex()));
        if (!problems.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, String.join(" ", problems));
        }

        String allergies = IntakeRules.allergies(answers);
        String chronic = IntakeRules.chronicDiseases(answers);
        String medicines = IntakeRules.currentMedicines(answers);
        patients.applyIntakeAnswers(patientId, allergies, chronic, medicines);

        IntakeForm saved = forms.save(new IntakeForm(patientId, r.language(), json.writeValueAsString(answers),
                r.signedDate(), currentUser.require(jwt).getId()));
        return new SavedDto(saved.getId(), patientId, saved.getLanguage(), saved.getSignedDate(), saved.getCreatedAt(),
                answers, IntakeRules.warnings(answers), IntakeRules.suggestedClassification(answers),
                allergies, chronic, medicines, false, true);
    }

    /**
     * The patient fills in the form in the app, in their language. Same checks as the staff form, but nothing is copied
     * to the patient record yet: the clinic reviews it first (verify).
     */
    @PostMapping("/api/patients/me/intake-forms")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasRole('PATIENT')")
    @Transactional
    public SavedDto submitOwn(@Valid @RequestBody PatientSaveRequest r, @AuthenticationPrincipal Jwt jwt) {
        Long patientId = currentUser.requirePatientId(jwt);
        List<String> problems = IntakeRules.problems(r.answers(), "FEMALE".equalsIgnoreCase(r.sex()));
        if (!problems.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, String.join(" ", problems));
        }
        IntakeForm saved = forms.save(IntakeForm.byPatient(patientId, r.language(), json.writeValueAsString(r.answers()),
                currentUser.require(jwt).getId()));
        return dto(saved);
    }

    /** Forms patients filled in the app that wait for the nurse / doctor. */
    @GetMapping("/api/intake-forms/to-review")
    @PreAuthorize("hasAnyRole('DOCTOR','NURSE')")
    @Transactional(readOnly = true)
    public List<SavedDto> toReview() {
        return forms.findBySubmittedByPatientTrueAndVerifiedAtIsNullOrderByCreatedAtAsc().stream().map(this::dto).toList();
    }

    /** Reviewed with the patient: now the allergies, illnesses and medicines go to the patient record. */
    @PatchMapping("/api/intake-forms/{id}/verify")
    @PreAuthorize("hasAnyRole('DOCTOR','NURSE')")
    @Transactional
    public SavedDto verify(@PathVariable Long id, @AuthenticationPrincipal Jwt jwt) {
        IntakeForm form = forms.findById(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Unknown form."));
        if (form.isVerified()) throw new ResponseStatusException(HttpStatus.CONFLICT, "This form was already reviewed.");
        Map<Integer, Answer> answers = json.readValue(form.getAnswers(), ANSWERS);
        patients.applyIntakeAnswers(form.getPatientId(), IntakeRules.allergies(answers), IntakeRules.chronicDiseases(answers),
                IntakeRules.currentMedicines(answers));
        form.verify(currentUser.require(jwt).getId());
        return dto(forms.save(form));
    }

    private SavedDto dto(IntakeForm f) {
        Map<Integer, Answer> answers = json.readValue(f.getAnswers(), ANSWERS);
        return new SavedDto(f.getId(), f.getPatientId(), f.getLanguage(), f.getSignedDate(), f.getCreatedAt(),
                answers, IntakeRules.warnings(answers), IntakeRules.suggestedClassification(answers),
                IntakeRules.allergies(answers), IntakeRules.chronicDiseases(answers), IntakeRules.currentMedicines(answers),
                f.isSubmittedByPatient(), f.isVerified());
    }

    @GetMapping("/api/patients/{patientId}/intake-forms")
    @PreAuthorize("hasAnyRole('DOCTOR','NURSE')")
    @Transactional(readOnly = true)
    public List<SavedDto> list(@PathVariable Long patientId) {
        return forms.findByPatientIdOrderByCreatedAtDesc(patientId).stream().map(this::dto).toList();
    }
}
