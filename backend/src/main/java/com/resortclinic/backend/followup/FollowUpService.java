package com.resortclinic.backend.followup;

import com.resortclinic.backend.clinic.ClinicSettingsService;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.resortclinic.backend.encounter.Encounter;
import com.resortclinic.backend.encounter.EncounterRepository;
import com.resortclinic.backend.patient.PatientService;

/**
 * The ONE place where follow-ups are created and changed. The encounter module (Menna) calls
 * {@link #createFromEncounter} and {@link #completeWithEncounter} – it never keeps its own copy.
 */
@Service
public class FollowUpService {

    private final FollowUpRepository followUps;
    private final PatientService patients;
    private final ClinicSettingsService clinic; // working hours: the bookable slots (clinic_settings, Flyway V15)

    private final EncounterRepository encounters; // walk-in visits keep the doctor busy too

    public FollowUpService(FollowUpRepository followUps, PatientService patients, ClinicSettingsService clinic,
                           EncounterRepository encounters) {
        this.encounters = encounters;
        this.clinic = clinic;
        this.followUps = followUps;
        this.patients = patients;
    }


    @Transactional(readOnly = true)
    public List<FollowUp> all() {
        return followUps.findAllByOrderByDateAscTimeAsc();
    }

    @Transactional(readOnly = true)
    public List<FollowUp> forPatient(Long patientId) {
        return followUps.findByPatientIdOrderByDateAscTimeAsc(patientId);
    }

    @Transactional(readOnly = true)
    public FollowUp get(Long id) {
        return followUps.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Follow-up " + id + " not found."));
    }

    /** Free clinic slots of a day (past times of today are not offered). */
    @Transactional(readOnly = true)
    public List<String> freeSlots(LocalDate date, LocalDate today, LocalTime now) {
        Set<String> taken = followUps.findByDate(date).stream()
                .map(FollowUp::getBookedSlot)
                .filter(s -> s != null)
                .collect(Collectors.toSet());
        List<LocalTime> walkIns = walkInTimes(date);
        return clinic.slots().stream()
                .filter(t -> !date.isEqual(today) || t.isAfter(now))
                .filter(t -> !taken.contains(FollowUp.slotKey(date, t)))
                .filter(t -> walkIns.stream().noneMatch(w -> inSlot(w, t)))
                .map(t -> t.toString().substring(0, 5))
                .toList();
    }

    /**
     * The one doctor's schedule = bookings AND visits. A walk-in visit (not started from a booking) keeps the doctor
     * busy in the 30-minute slot it started in, so that slot is not offered to patients. Visits started from a booking
     * are already counted by the booking's slot.
     */
    private List<LocalTime> walkInTimes(LocalDate date) {
        return encounters.findByVisitDateTimeBetweenOrderByVisitDateTimeDesc(date.atStartOfDay(), date.plusDays(1).atStartOfDay())
                .stream()
                .filter(e -> e.getFollowUpId() == null)
                .map(Encounter::getVisitDateTime)
                .map(dt -> dt.toLocalTime())
                .toList();
    }

    private static boolean inSlot(LocalTime visit, LocalTime slot) {
        return !visit.isBefore(slot) && visit.isBefore(slot.plusMinutes(SLOT_MINUTES));
    }

    private static final int SLOT_MINUTES = 30;

    @Transactional
    public FollowUp createByStaff(Long patientId, LocalDate date, LocalTime time, String reason) {
        requireClinicSlot(time);
        return create(patientId, null, FollowUp.Source.STAFF, date, time, reason, FollowUp.Status.UPCOMING);
    }

    /** Called by the encounter module when the doctor ticks "Follow-up: Yes". */
    @Transactional
    public FollowUp createFromEncounter(Long patientId, Long encounterId, LocalDate date, LocalTime time,
                                       String reason) {
        requireClinicSlot(time);
        return create(patientId, encounterId, FollowUp.Source.ENCOUNTER, date, time, reason,
                FollowUp.Status.UPCOMING);
    }

    /** Patient portal: a request that the nurse confirms or declines. Only clinic slots, not in the past. */
    @Transactional
    public FollowUp book(Long patientId, LocalDate date, LocalTime time, String reason, LocalDate today) {
        if (date.isBefore(today)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "The date is in the past.");
        }
        if (!clinic.slots().contains(time)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Please choose one of the clinic time slots.");
        }
        if (walkInTimes(date).stream().anyMatch(w -> inSlot(w, time))) {
            throw slotTaken(date, time); // the doctor sees a walk-in patient then
        }
        return create(patientId, null, FollowUp.Source.PATIENT_BOOKING, date, time, reason,
                FollowUp.Status.REQUESTED);
    }

    /** One doctor: a planned visit is only possible in a 30-minute slot of the clinic hours (clinic_settings). */
    private void requireClinicSlot(LocalTime time) {
        if (!clinic.slots().contains(time)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "The doctor only sees patients in the clinic hours – choose one of the clinic time slots.");
        }
    }

    @Transactional
    public FollowUp confirm(Long id) {
        FollowUp f = get(id);
        f.confirm();
        return f;
    }

    @Transactional
    public FollowUp decline(Long id) {
        FollowUp f = get(id);
        f.decline();
        return f;
    }

    @Transactional
    public FollowUp markMissed(Long id) {
        FollowUp f = get(id);
        f.markMissed();
        return f;
    }

    @Transactional
    public FollowUp reschedule(Long id, LocalDate date, LocalTime time) {
        if (java.time.LocalDateTime.of(date, time).isBefore(java.time.LocalDateTime.now())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "The new date and time cannot be in the past.");
        }
        requireClinicSlot(time);
        FollowUp f = get(id);
        if (followUps.existsByBookedSlotAndIdNot(FollowUp.slotKey(date, time), id)) {
            throw slotTaken(date, time);
        }
        f.reschedule(date, time);
        return f;
    }

    @Transactional
    public FollowUp undoMissed(Long id) {
        FollowUp f = get(id);
        f.undoMissed();
        return f;
    }

    /**
     * Patient portal: book a MISSED appointment again (same reason, a new free time). The new booking is a
     * request the nurse confirms; the missed one stays MISSED (statistics) and links to the new one.
     */
    @Transactional
    public FollowUp rebookMissed(Long patientId, Long missedId, LocalDate date, LocalTime time, LocalDate today) {
        FollowUp missed = get(missedId);
        if (!missed.getPatientId().equals(patientId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Appointment not found.");
        }
        if (missed.getStatus() != FollowUp.Status.MISSED || missed.getRebookedAs() != null) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Only a missed appointment can be booked again, once.");
        }
        FollowUp booking = book(patientId, date, time, missed.getReason(), today);
        missed.markRebooked(booking.getId());
        return booking;
    }

    /** "Start visit": called by the encounter module when the linked encounter is saved. */
    @Transactional
    public FollowUp completeWithEncounter(Long followUpId, Long encounterId) {
        FollowUp f = get(followUpId);
        f.complete(encounterId);
        return f;
    }

    private FollowUp create(Long patientId, Long encounterId, FollowUp.Source source, LocalDate date,
                            LocalTime time, String reason, FollowUp.Status status) {
        patients.get(patientId);   // 404 if the patient does not exist
        if (followUps.existsByBookedSlot(FollowUp.slotKey(date, time))) {
            throw slotTaken(date, time);
        }
        return followUps.save(new FollowUp(patientId, encounterId, source, date, time, reason.trim(), status));
    }

    private static ResponseStatusException slotTaken(LocalDate date, LocalTime time) {
        return new ResponseStatusException(HttpStatus.CONFLICT,
                "The time " + date + " " + time + " is already booked. Please choose another time.");
    }
}
