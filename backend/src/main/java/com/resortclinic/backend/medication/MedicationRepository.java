package com.resortclinic.backend.medication;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface MedicationRepository extends JpaRepository<Medication, Long> {

    Optional<Medication> findByNameIgnoreCase(String name);

    @Query("SELECT DISTINCT m FROM Medication m LEFT JOIN FETCH m.batches ORDER BY m.name")
    List<Medication> findAllWithBatches();
}
