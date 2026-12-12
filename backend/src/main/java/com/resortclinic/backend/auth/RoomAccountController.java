package com.resortclinic.backend.auth;

import java.time.LocalDate;
import java.util.List;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import com.resortclinic.backend.user.Role;
import com.resortclinic.backend.user.User;
import com.resortclinic.backend.user.UserRepository;

/**
 * Room-based guest login (doctor's feedback, P1). Every hotel room has one permanent account (e.g. SR-214).
 * The HOTEL opens and closes it when the guest checks in and out (see hotel/HotelController) – the clinic
 * cannot. Nurse or doctor only look:
 *   GET /api/auth/room-accounts      every room, who is checked in, until when
 * The guest logs in on the Patient tab with the room ID and the password from the hotel.
 */
@RestController
public class RoomAccountController {

    /** checkInDate: the guest's arrival (from the patient record) – the hotel needs it when a guest forgets the password. */
    public record RoomDto(String roomId, boolean occupied, Long patientId, String guestName, LocalDate checkInDate,
                          LocalDate checkOutDate) {
        public static RoomDto from(User u) {
            return from(u, null);
        }

        public static RoomDto from(User u, LocalDate checkInDate) {
            boolean occupied = u.getPatientId() != null && u.canLogIn(LocalDate.now());
            return new RoomDto(u.getUsername().toUpperCase(), occupied, occupied ? u.getPatientId() : null,
                    occupied ? u.getFullName() : null, occupied ? checkInDate : null, occupied ? u.getCheckOutDate() : null);
        }
    }

    private final UserRepository users;

    public RoomAccountController(UserRepository users) {
        this.users = users;
    }

    @GetMapping("/api/auth/room-accounts")
    @PreAuthorize("hasAnyRole('DOCTOR','NURSE')")
    @Transactional(readOnly = true)
    public List<RoomDto> rooms() {
        return users.findByRoleAndPhoneNumberIsNullOrderByUsername(Role.PATIENT).stream().map(RoomDto::from).toList();
    }
}
