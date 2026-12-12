package com.resortclinic.backend.patient;

import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.resortclinic.backend.stay.GuestStayRepository;

@Service
public class PatientService {

    private final PatientRepository patients;
    private final GuestStayRepository stays;

    public PatientService(PatientRepository patients, GuestStayRepository stays) {
        this.patients = patients;
        this.stays = stays;
    }

    @Transactional(readOnly = true)
    public List<Patient> search(String q) {
        return (q == null || q.isBlank()) ? patients.findAllByOrderByFullNameAsc() : patients.search(q.trim());
    }

    /** Used by other modules too (encounters, follow-ups, intake forms): 404 if the patient does not exist. */
    @Transactional(readOnly = true)
    public Patient get(Long id) {
        return patients.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Patient " + id + " not found."));
    }

    @Transactional
    public Patient create(PatientRequest request) {
        return patients.save(new Patient(request));
    }

    /**
     * The clinic edits the record. While the guest is checked in, the stay belongs to the hotel (user decision, Dec 2026):
     * patient type, hotel, room, arrival and departure stay as the hotel sent them – the hotel changes them, and
     * HotelService writes the change into this record at once.
     */
    @Transactional
    public Patient update(Long id, PatientRequest request) {
        Patient patient = get(id);
        if (stays.existsByPatientIdAndCheckedOutAtIsNull(id)) {
            patient.updateKeepingHotelStay(request);
        } else {
            patient.update(request);
        }
        return patients.save(patient);
    }

    /** Called by the intake-form module (Marvey): answers from the form are saved in the record. */
    @Transactional
    public Patient applyIntakeAnswers(Long id, String allergies, String chronicDiseases, String currentMedicines) {
        Patient patient = get(id);
        patient.applyIntakeAnswers(allergies, chronicDiseases, currentMedicines);
        return patients.save(patient);
    }
}
