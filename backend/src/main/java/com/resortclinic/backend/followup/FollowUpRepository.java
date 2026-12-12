package com.resortclinic.backend.followup;

import java.time.LocalDate;
import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

public interface FollowUpRepository extends JpaRepository<FollowUp, Long> {

    boolean existsByBookedSlot(String bookedSlot);

    boolean existsByBookedSlotAndIdNot(String bookedSlot, Long id);

    List<FollowUp> findAllByOrderByDateAscTimeAsc();

    List<FollowUp> findByDate(LocalDate date);

    List<FollowUp> findByPatientIdOrderByDateAscTimeAsc(Long patientId);
}
