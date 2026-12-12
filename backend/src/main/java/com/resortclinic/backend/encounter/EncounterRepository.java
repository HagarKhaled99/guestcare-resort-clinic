package com.resortclinic.backend.encounter;

import java.time.LocalDateTime;
import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

public interface EncounterRepository extends JpaRepository<Encounter, Long> {

    List<Encounter> findByPatientIdOrderByVisitDateTimeDesc(Long patientId);

    List<Encounter> findByVisitDateTimeBetweenOrderByVisitDateTimeDesc(LocalDateTime from, LocalDateTime to);
}
