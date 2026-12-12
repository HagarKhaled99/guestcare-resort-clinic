package com.resortclinic.backend.encounter;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

public interface ClassificationRepository extends JpaRepository<Classification, Long> {

    Optional<Classification> findByNameIgnoreCase(String name);

    List<Classification> findByActiveTrueOrderByIdAsc();
}
