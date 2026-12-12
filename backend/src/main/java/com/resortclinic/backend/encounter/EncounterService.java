package com.resortclinic.backend.encounter;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.resortclinic.backend.encounter.EncounterDtos.CreateRequest;
import com.resortclinic.backend.encounter.EncounterDtos.EncounterDto;
import com.resortclinic.backend.encounter.EncounterDtos.PrescriptionDto;
import com.resortclinic.backend.encounter.EncounterDtos.PrescriptionRequest;
import com.resortclinic.backend.encounter.EncounterDtos.VitalSignsDto;
import com.resortclinic.backend.followup.FollowUp;
import com.resortclinic.backend.followup.FollowUpService;
import com.resortclinic.backend.medication.Medication;
import com.resortclinic.backend.medication.MedicationService;
import com.resortclinic.backend.patient.Patient;
import com.resortclinic.backend.patient.PatientService;

/**
 * Saves an encounter and everything linked to it, in ONE transaction (all or nothing):
 *  - vital signs
 *  - prescriptions -> stock is taken out (MedicationService.dispense, FEFO)      [Salma's module]
 *  - "Follow-up: Yes" -> one entry in the shared follow-up list                   [Ahmed's module]
 *  - opened with "Start visit" -> that follow-up becomes COMPLETED                [Ahmed's module]
 * If anything fails (not enough stock, slot already booked …) nothing is saved.
 */
@Service
public class EncounterService {

    private final EncounterRepository encounters;
    private final ClassificationRepository classifications;
    private final PatientService patients;
    private final MedicationService medications;
    private final FollowUpService followUps;

    public EncounterService(EncounterRepository encounters, ClassificationRepository classifications,
                            PatientService patients, MedicationService medications, FollowUpService followUps) {
        this.encounters = encounters;
        this.classifications = classifications;
        this.patients = patients;
        this.medications = medications;
        this.followUps = followUps;
    }

    @Transactional
    public EncounterDto create(CreateRequest r, Long doctorId) {
        Patient patient = patients.get(r.patientId());
        Classification classification = classifications.findByNameIgnoreCase(r.classification().trim())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST,
                        "Unknown classification: " + r.classification()));

        Encounter encounter = new Encounter(patient.getId(), doctorId, classification, r.complaint().trim(),
                r.history(), r.examination(), r.diagnosis().trim(), r.diagnosisStatus(), r.treatment(),
                r.instructions(), r.notes());

        if (r.vitalSigns() != null) {
            VitalSigns vitals = new VitalSigns(encounter);
            vitals.update(r.vitalSigns());
            encounter.setVitalSigns(vitals);
        }

        List<String> warnings = new ArrayList<>();
        List<PrescriptionRequest> lines = r.prescriptions() == null ? List.of() : r.prescriptions();
        for (PrescriptionRequest line : lines) {
            Medication med = medications.get(line.medicationId());
            String warning = AllergyChecker.check(patient.getAllergies(), med.getName());
            if (warning != null) warnings.add(warning);
            encounter.addPrescription(new Prescription(encounter, med.getId(), line.quantity(), line.dose(),
                    line.frequency(), line.durationDays()));
        }

        encounter = encounters.saveAndFlush(encounter);   // prescriptions get their ids here

        for (Prescription p : encounter.getPrescriptions()) {
            medications.dispense(p.getMedicationId(), p.getQuantity(), doctorId, p.getId(), LocalDate.now());
        }

        Long plannedFollowUpId = null;
        if (r.followUp() != null) {
            FollowUp planned = followUps.createFromEncounter(patient.getId(), encounter.getId(),
                    r.followUp().date(), r.followUp().time(), r.followUp().reason());
            plannedFollowUpId = planned.getId();
        }

        if (r.fromFollowUpId() != null) {
            followUps.completeWithEncounter(r.fromFollowUpId(), encounter.getId());
            encounter.linkFollowUp(r.fromFollowUpId());
        }

        return toDto(encounter, plannedFollowUpId, warnings);
    }

    @Transactional
    public EncounterDto updateVitalSigns(Long encounterId, VitalSignsDto dto) {
        Encounter encounter = get(encounterId);
        VitalSigns vitals = encounter.getVitalSigns();
        if (vitals == null) {
            vitals = new VitalSigns(encounter);
            encounter.setVitalSigns(vitals);
        }
        vitals.update(dto);
        return toDto(encounters.save(encounter), null, List.of());
    }

    @Transactional(readOnly = true)
    public Encounter get(Long id) {
        return encounters.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Encounter " + id + " not found."));
    }

    @Transactional(readOnly = true)
    public EncounterDto getDto(Long id) {
        return toDto(get(id), null, List.of());
    }

    @Transactional(readOnly = true)
    public List<EncounterDto> forPatient(Long patientId) {
        patients.get(patientId);
        return encounters.findByPatientIdOrderByVisitDateTimeDesc(patientId).stream()
                .map(e -> toDto(e, null, List.of())).toList();
    }

    @Transactional(readOnly = true)
    public List<EncounterDto> onDay(LocalDate day) {
        return between(day, day);
    }

    /** All visits from the first to the last day (both included), newest first. */
    @Transactional(readOnly = true)
    public List<EncounterDto> between(LocalDate first, LocalDate last) {
        return encounters.findByVisitDateTimeBetweenOrderByVisitDateTimeDesc(first.atStartOfDay(),
                        last.plusDays(1).atStartOfDay()).stream()
                .map(e -> toDto(e, null, List.of())).toList();
    }

    @Transactional(readOnly = true)
    public List<String> classificationNames() {
        return classifications.findByActiveTrueOrderByIdAsc().stream().map(Classification::getName).toList();
    }

    private EncounterDto toDto(Encounter e, Long plannedFollowUpId, List<String> warnings) {
        Map<Long, String> medNames = e.getPrescriptions().stream()
                .map(Prescription::getMedicationId).distinct()
                .collect(Collectors.toMap(Function.identity(), id -> medications.get(id).getName()));
        List<PrescriptionDto> prescriptions = e.getPrescriptions().stream()
                .map(p -> new PrescriptionDto(p.getId(), p.getMedicationId(), medNames.get(p.getMedicationId()),
                        p.getQuantity(), p.getDose(), p.getFrequency(), p.getDurationDays()))
                .toList();
        VitalSigns v = e.getVitalSigns();
        return new EncounterDto(e.getId(), e.getPatientId(), e.getDoctorId(), e.getVisitDateTime(),
                e.getClassification().getName(), e.getComplaint(), e.getHistory(), e.getExamination(),
                e.getDiagnosis(), e.getDiagnosisStatus().name(), e.getTreatment(), e.getInstructions(),
                e.getNotes(), v == null ? null : v.toDto(), v == null ? List.of() : v.warnings(),
                prescriptions, e.getFollowUpId(), plannedFollowUpId, warnings);
    }
}
