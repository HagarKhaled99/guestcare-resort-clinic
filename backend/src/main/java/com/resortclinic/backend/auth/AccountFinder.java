package com.resortclinic.backend.auth;

import java.time.LocalDate;
import java.util.Optional;

import org.springframework.stereotype.Component;

import com.resortclinic.backend.patient.PatientRepository;
import com.resortclinic.backend.user.User;
import com.resortclinic.backend.user.UserRepository;

/**
 * Finds the account a person means when they sign in or press "Forgot password?" (owner: Hagar):
 * a username, a room written as "SR-214", "sr 214" or "SR214", or a checked-in guest's own name
 * (guests often do not remember their room number). The frontend demo mode uses the same rules (auth.js).
 */
@Component
public class AccountFinder {

    private final UserRepository users;
    private final PatientRepository patients;

    public AccountFinder(UserRepository users, PatientRepository patients) {
        this.users = users;
        this.patients = patients;
    }

    public Optional<User> find(String typed) {
        String key = typed.trim().replaceAll("\\s+", " ").toLowerCase();
        String room = key.replaceAll("^([a-z]+)[\\s-]*(\\d+)$", "$1-$2");
        return users.findByUsername(key)
                .or(() -> users.findByUsername(room))
                .or(() -> patients.findAllByOrderByFullNameAsc().stream()
                        .filter(p -> p.getFullName().trim().replaceAll("\\s+", " ").equalsIgnoreCase(key))
                        .map(p -> users.findByPatientId(p.getId()))
                        .flatMap(Optional::stream)
                        .filter(u -> u.canLogIn(LocalDate.now()))
                        .findFirst());
    }
}
