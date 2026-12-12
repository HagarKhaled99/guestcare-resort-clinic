package com.resortclinic.backend.emergency;

import java.util.Collection;
import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

public interface EmergencyAlertRepository extends JpaRepository<EmergencyAlert, Long> {

    List<EmergencyAlert> findAllByOrderByCreatedAtDesc();

    List<EmergencyAlert> findByStatusInOrderByCreatedAtDesc(Collection<EmergencyAlert.Status> statuses);

    List<EmergencyAlert> findByReporterPatientIdOrderByCreatedAtDesc(Long patientId);
}
