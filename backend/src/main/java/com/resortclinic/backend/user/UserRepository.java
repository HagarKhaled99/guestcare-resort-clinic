package com.resortclinic.backend.user;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

public interface UserRepository extends JpaRepository<User, Long> {

    Optional<User> findByUsername(String username);

    boolean existsByUsername(String username);

    Optional<User> findByPatientId(Long patientId);

    /** Room accounts (patients without a phone number), sorted by room. */
    List<User> findByRoleAndPhoneNumberIsNullOrderByUsername(Role role);

    /** Guests whose departure day has passed but who are still checked in. */
    List<User> findByActiveTrueAndCheckOutDateBefore(LocalDate day);
}
