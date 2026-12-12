package com.resortclinic.backend.stay;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

public interface GuestStayRepository extends JpaRepository<GuestStay, Long> {

    /** The stay that is going on in this room login now (at most one). */
    Optional<GuestStay> findFirstByRoomAccountIdAndCheckedOutAtIsNull(Long roomAccountId);

    List<GuestStay> findByCheckedOutAtIsNullOrderByRoomAsc();

    List<GuestStay> findByCheckedOutAtIsNotNullOrderByCheckedOutAtDesc();

    List<GuestStay> findByPatientIdOrderByArrivalDateDesc(Long patientId);

    /** The guest is in a hotel room now (the stay is still open). */
    boolean existsByPatientIdAndCheckedOutAtIsNull(Long patientId);
}
