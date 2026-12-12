package com.resortclinic.backend.hotel;

import java.security.SecureRandom;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.resortclinic.backend.auth.PasswordResetRequestRepository;
import com.resortclinic.backend.auth.RoomAccountController.RoomDto;
import com.resortclinic.backend.hotel.HotelDtos.CheckInRequest;
import com.resortclinic.backend.hotel.HotelDtos.CheckInResult;
import com.resortclinic.backend.hotel.HotelDtos.EmployeeRequest;
import com.resortclinic.backend.hotel.HotelDtos.EmployeeResult;
import com.resortclinic.backend.hotel.HotelDtos.Person;
import com.resortclinic.backend.patient.Patient;
import com.resortclinic.backend.patient.PatientRepository;
import com.resortclinic.backend.patient.PatientRequest;
import com.resortclinic.backend.stay.StayService;
import com.resortclinic.backend.user.Role;
import com.resortclinic.backend.user.User;
import com.resortclinic.backend.user.UserRepository;

/**
 * The hotel opens and closes the guests' room logins (owner: Hagar). Doctors and nurses cannot.
 *
 * Check-in: the clinic looks for the guest among its patients (same name and date of birth, e.g. a walk-in
 * the clinic registered before). Found → the stay is updated; not found → a new patient record is made.
 * Either way the record is linked to the room account, so everything the clinic plans for this patient
 * (a follow-up after a visit, an answer to an emergency report) shows in the guest's room login.
 */
@Service
public class HotelService {

    private static final SecureRandom RANDOM = new SecureRandom();
    public static final String STAFF_HOUSING = "Staff housing";

    private final UserRepository users;
    private final PatientRepository patients;
    private final PasswordEncoder passwordEncoder;

    private final PasswordResetRequestRepository resetRequests;
    private final StayService stays;

    public HotelService(UserRepository users, PatientRepository patients, PasswordEncoder passwordEncoder,
                        PasswordResetRequestRepository resetRequests, StayService stays) {
        this.resetRequests = resetRequests;
        this.stays = stays;
        this.users = users;
        this.patients = patients;
        this.passwordEncoder = passwordEncoder;
    }

    @Transactional(readOnly = true)
    public List<RoomDto> rooms(String scope) {
        return users.findByRoleAndPhoneNumberIsNullOrderByUsername(Role.PATIENT).stream()
                .filter(u -> scope == null || u.getUsername().toUpperCase().startsWith(scope + "-"))
                .map(u -> RoomDto.from(u, u.getPatientId() == null ? null
                        : patients.findById(u.getPatientId()).map(p -> p.getArrivalDate()).orElse(null)))
                .toList();
    }

    @Transactional
    public CheckInResult checkIn(CheckInRequest r, String scope) {
        String roomId = r.roomId().trim().toUpperCase();
        requireOwnHotel(roomId, scope);
        String hotel = Hotels.nameOf(roomId).orElseThrow(() -> bad("Unknown hotel code in " + roomId
                + " – use " + String.join(", ", Hotels.NAMES.keySet().stream().sorted().toList()) + "."));
        LocalDate today = LocalDate.now();
        if (r.arrivalDate().isAfter(today)) throw bad("The guest is checked in on the arrival day, not before.");
        if (r.departureDate().isBefore(today)) throw bad("The departure date is in the past.");
        if (r.departureDate().isBefore(r.arrivalDate())) throw bad("The departure date cannot be before the arrival date.");
        if (r.guest().phone() == null || r.guest().phone().isBlank()) {
            throw bad("The guest's phone number is needed: the clinic calls it back, and the guest uses it to get a new room password.");
        }

        // The hotel knows its rooms: a room the clinic has not seen yet gets its account now
        User room = users.findByUsername(roomId.toLowerCase()).filter(User::isRoomAccount)
                .orElseGet(() -> users.save(User.emptyRoom(roomId)));
        if (room.getPatientId() != null && room.canLogIn(today)) {
            throw conflict("Room " + roomId + " is still occupied by " + room.getFullName() + " – check that guest out first.");
        }

        Optional<Patient> known = findKnown(r.guest(), Patient.Type.GUEST);
        known.flatMap(p -> users.findByPatientId(p.getId())).ifPresent(account -> {
            if (account.isRoomAccount() && account.canLogIn(today)) {
                throw conflict(account.getFullName() + " is already checked in to room " + account.getUsername().toUpperCase() + ".");
            }
        });

        Person g = r.guest();
        Patient guest = known.orElseGet(() -> newPatient(g, Patient.Type.GUEST));
        guest.updateFromHotel(Patient.Type.GUEST, hotel, Hotels.roomNumber(roomId), r.arrivalDate(), r.departureDate(),
                g.phone(), g.address(), g.nationality(), g.language());
        guest = patients.save(guest);

        boolean generated = r.password() == null || r.password().isBlank();
        String password = generated ? newPassword() : r.password();
        resetRequests.closePendingFor(room.getId()); // a request of the guest before must not reach this guest's room
        room.checkIn(guest.getId(), guest.getFullName(), passwordEncoder.encode(password), r.departureDate());
        room = users.save(room);
        stays.open(room, guest.getId(), hotel, r.arrivalDate(), r.departureDate()); // the stay is kept for ever (guest_stays)
        return new CheckInResult(roomId, hotel, guest.getId(), guest.getFullName(), known.isEmpty(), r.departureDate(),
                generated ? password : null);
    }

    /** The guest leaves: the room login stops at once and the room is free for the next guest. */
    @Transactional
    public RoomDto checkOut(String roomId, String scope) {
        User room = room(roomId, scope);
        if (room.getPatientId() != null) {
            patients.findById(room.getPatientId()).ifPresent(p -> {
                LocalDate today = LocalDate.now();
                if (p.getDepartureDate() == null || p.getDepartureDate().isAfter(today)) p.changeDeparture(today); // left early
            });
        }
        stays.close(room, false); // the stay moves to the checked-out guests (guest_stays), nothing is deleted
        room.checkOut();
        resetRequests.closePendingFor(room.getId());
        return RoomDto.from(users.save(room));
    }

    /** The stay is extended or shortened: the room login works until the end of the new day. */
    @Transactional
    public RoomDto changeDeparture(String roomId, LocalDate departure, String scope) {
        User room = room(roomId, scope);
        LocalDate today = LocalDate.now();
        if (room.getPatientId() == null || !room.canLogIn(today)) throw conflict("Room " + roomId.toUpperCase() + " is empty.");
        if (departure.isBefore(today)) throw bad("The departure date is in the past.");
        room.changeCheckOutDate(departure);
        stays.changeDeparture(room, departure);
        patients.findById(room.getPatientId()).ifPresent(p -> p.changeDeparture(departure));
        return RoomDto.from(users.save(room));
    }

    /** A resort employee: patient record (type STAFF) + portal account with the phone number as username. */
    @Transactional
    public EmployeeResult registerEmployee(EmployeeRequest r) {
        Person e = r.person();
        if (e.phone() == null || e.phone().isBlank()) throw bad("The employee needs a phone number (it is the username).");
        String username = e.phone().replace(" ", "");
        Optional<Patient> known = findKnown(e, Patient.Type.STAFF);
        if (known.flatMap(p -> users.findByPatientId(p.getId())).isPresent()) {
            throw conflict(e.fullName().trim() + " already has a portal account.");
        }
        if (users.existsByUsername(username)) throw conflict("An account with the phone number " + e.phone() + " already exists.");

        Patient employee = known.orElseGet(() -> newPatient(e, Patient.Type.STAFF));
        String housing = r.housing() == null || r.housing().isBlank() ? STAFF_HOUSING : r.housing().trim();
        employee.updateFromHotel(Patient.Type.STAFF, housing, r.room(), null, null,
                e.phone(), e.address(), e.nationality(), e.language());
        employee = patients.save(employee);

        String password = newPassword();
        users.save(User.patientAccount(employee.getFullName(), username, passwordEncoder.encode(password), employee.getId()));
        return new EmployeeResult(employee.getId(), employee.getFullName(), known.isEmpty(), username, password);
    }

    /** Same date of birth and the same name (spaces and capital letters ignored). */
    private Optional<Patient> findKnown(Person person, Patient.Type type) {
        String name = normalName(person.fullName());
        return patients.findByDateOfBirth(person.dateOfBirth()).stream()
                .filter(p -> p.getPatientType() == type && normalName(p.getFullName()).equals(name))
                .findFirst();
    }

    private static String normalName(String name) {
        return name.trim().replaceAll("\\s+", " ").toLowerCase();
    }

    private Patient newPatient(Person p, Patient.Type type) {
        return new Patient(new PatientRequest(p.fullName().trim(), p.dateOfBirth(), p.sex(), p.nationality().trim(), p.phone(),
                p.address(), type.name(), null, null, null, null, null, p.language(), null, null));
    }

    /**
     * New guest in the room, or the guest forgot the password at the desk: a new temporary password (shown once),
     * the guest must choose an own one at the next sign-in. Waiting "forgot password" requests are closed.
     */
    @Transactional
    public NewPassword newRoomPassword(String roomId, String scope) {
        User room = room(roomId, scope);
        if (room.getPatientId() == null || !room.canLogIn(LocalDate.now())) throw conflict("Room " + roomId.toUpperCase() + " is empty.");
        String password = newPassword();
        room.changePassword(passwordEncoder.encode(password), true);
        resetRequests.closePendingFor(room.getId());
        users.save(room);
        return new NewPassword(room.getUsername().toUpperCase(), room.getFullName(), password);
    }

    public record NewPassword(String roomId, String guestName, String temporaryPassword) {
    }

    /** A reception works only on the rooms of its own hotel. */
    static void requireOwnHotel(String roomId, String scope) {
        if (scope != null && !roomId.trim().toUpperCase().startsWith(scope + "-")) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Room " + roomId.toUpperCase() + " belongs to another hotel.");
        }
    }

    private User room(String roomId, String scope) {
        requireOwnHotel(roomId, scope);
        return users.findByUsername(roomId.trim().toLowerCase())
                .filter(User::isRoomAccount)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Unknown room " + roomId + "."));
    }

    private static String newPassword() {
        return String.format("%06d", RANDOM.nextInt(1_000_000));
    }

    private static ResponseStatusException bad(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }

    private static ResponseStatusException conflict(String message) {
        return new ResponseStatusException(HttpStatus.CONFLICT, message);
    }
}
