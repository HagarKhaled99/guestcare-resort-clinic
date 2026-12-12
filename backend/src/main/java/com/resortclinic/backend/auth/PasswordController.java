package com.resortclinic.backend.auth;

import java.security.SecureRandom;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import com.resortclinic.backend.patient.PatientRepository;
import com.resortclinic.backend.user.CurrentUserService;
import com.resortclinic.backend.user.Role;
import com.resortclinic.backend.user.User;
import com.resortclinic.backend.user.UserRepository;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Change and reset passwords (owner: Hagar). The clinic has no e-mail server, so a reset goes through the staff:
 *   POST /api/auth/change-password                      (logged in) {"currentPassword":"..","newPassword":".."}
 *   POST /api/auth/password-reset-requests              (no login)  {"username":"nurse"}, or for a hotel room
 *                                                       {"username":"SR-214","phone":"+49 15122334455","checkInDate":"2026-12-03"}
 *        A room guest proves who they are with the phone number they gave the hotel and the check-in date. A guest who
 *        already left cannot ask for the next guest's room: the details would not match, and a request still waiting
 *        is closed when the hotel checks the room out or in (HotelService). The reception then CALLS the number on
 *        record to give the temporary password – never a number the person typed in the request.
 *   Who resets (user decision, Dec 2026: the clinic does not handle guest accounts at all):
 *   GET  /api/auth/password-reset-requests              doctor: staff accounts (doctor / nurse) only
 *   POST /api/auth/password-reset-requests/{id}/reset   doctor: gives a temporary 6-digit password (shown once)
 *   GET  /api/hotel/password-requests                   hotel: guests (rooms of its own hotel; central = all) + employees
 *   POST /api/hotel/password-requests/{id}/reset        hotel: same, for those accounts
 */
@RestController
public class PasswordController {

    public record ChangePasswordRequest(@NotBlank String currentPassword,
                                        @NotBlank @Size(min = 4, max = 64, message = "The new password needs at least 4 characters") String newPassword) {
    }

    public record ResetRequestBody(@NotBlank String username, @Size(max = 30) String phone, LocalDate checkInDate) {
    }

    /**
     * identityChecked: a room guest's phone number and check-in date matched the hotel's record.
     * phone: the number on record – the nurse calls THIS number to give the temporary password.
     */
    public record ResetRequestDto(Long id, String username, String name, String role, LocalDateTime requestedAt,
                                  boolean identityChecked, String phone) {
    }

    private ResetRequestDto toDto(PasswordResetRequest r) {
        User u = r.getUser();
        String phone = u.getPhoneNumber() != null ? u.getPhoneNumber()
                : u.getPatientId() == null ? null : patients.findById(u.getPatientId()).map(p -> p.getPhone()).orElse(null);
        return new ResetRequestDto(r.getId(), u.isRoomAccount() ? u.getUsername().toUpperCase() : u.getUsername(),
                u.getFullName(), u.getRole().name().toLowerCase(), r.getRequestedAt(), u.isRoomAccount(), phone);
    }

    public record ResetResult(String username, String name, String temporaryPassword) {
    }

    public record Message(String message) {
    }

    /** Same answer whether the account exists or not, so nobody can find out which usernames exist. */
    static final String NO_MATCH =
            "The phone number or check-in date does not match what the hotel saved for this room. Please check them or ask reception.";
    static final String REQUEST_SENT = "Your request was sent. Guests and resort employees: the hotel reception calls you "
            + "with a new password. Clinic staff: the doctor gives you a temporary password.";

    private static final SecureRandom RANDOM = new SecureRandom();

    private final UserRepository users;
    private final PasswordResetRequestRepository requests;
    private final PasswordEncoder passwordEncoder;
    private final CurrentUserService currentUser;
    private final AccountFinder accounts;
    private final PatientRepository patients;

    public PasswordController(UserRepository users, PasswordResetRequestRepository requests, PasswordEncoder passwordEncoder,
                              CurrentUserService currentUser, AccountFinder accounts, PatientRepository patients) {
        this.users = users;
        this.patients = patients;
        this.accounts = accounts;
        this.requests = requests;
        this.passwordEncoder = passwordEncoder;
        this.currentUser = currentUser;
    }

    @PostMapping("/api/auth/change-password")
    @Transactional
    public UserDto changePassword(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody ChangePasswordRequest r) {
        User me = currentUser.require(jwt);
        if (!passwordEncoder.matches(r.currentPassword(), me.getPasswordHash())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "The current password is not correct.");
        }
        if (r.currentPassword().equals(r.newPassword())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Choose a password different from the current one.");
        }
        me.changePassword(passwordEncoder.encode(r.newPassword()), false);
        return UserDto.from(users.save(me));
    }

    @PostMapping("/api/auth/password-reset-requests")
    @ResponseStatus(HttpStatus.ACCEPTED)
    @Transactional
    public Message requestReset(@Valid @RequestBody ResetRequestBody r) {
        var account = accounts.find(r.username()).filter(u -> u.canLogIn(LocalDate.now())); // empty rooms cannot be reset
        // A room guest whose phone / check-in date do not match is told so (before: silently dropped, the guest waited
        // for nothing). The same answer for an unknown or empty room, so nobody learns which rooms are occupied.
        boolean guestForm = r.phone() != null || r.checkInDate() != null;
        if (account.map(User::isRoomAccount).orElse(guestForm) && !account.map(u -> provesIdentity(u, r)).orElse(false)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, NO_MATCH);
        }
        account.filter(u -> !requests.existsByUserIdAndStatus(u.getId(), PasswordResetRequest.PENDING))
                .ifPresent(u -> requests.save(new PasswordResetRequest(u)));
        return new Message(REQUEST_SENT);
    }

    @GetMapping("/api/auth/password-reset-requests")
    @PreAuthorize("hasRole('DOCTOR')")
    @Transactional(readOnly = true)
    public List<ResetRequestDto> pending() {
        return pendingFor(PasswordController::isStaffAccount);
    }

    @PostMapping("/api/auth/password-reset-requests/{id}/reset")
    @PreAuthorize("hasRole('DOCTOR')")
    @Transactional(noRollbackFor = ResponseStatusException.class) // a request of a guest who left stays closed
    public ResetResult reset(@AuthenticationPrincipal Jwt jwt, @PathVariable Long id) {
        return resetFor(currentUser.require(jwt), id, PasswordController::isStaffAccount,
                "Guest and employee passwords are reset by the hotel reception.");
    }

    @GetMapping("/api/hotel/password-requests")
    @PreAuthorize("hasRole('HOTEL')")
    @Transactional(readOnly = true)
    public List<ResetRequestDto> hotelPending(@AuthenticationPrincipal Jwt jwt) {
        String code = currentUser.require(jwt).getHotelCode();
        return pendingFor(account -> hotelMayReset(code, account));
    }

    @PostMapping("/api/hotel/password-requests/{id}/reset")
    @PreAuthorize("hasRole('HOTEL')")
    @Transactional(noRollbackFor = ResponseStatusException.class)
    public ResetResult hotelReset(@AuthenticationPrincipal Jwt jwt, @PathVariable Long id) {
        User me = currentUser.require(jwt);
        return resetFor(me, id, account -> hotelMayReset(me.getHotelCode(), account),
                "This request belongs to another hotel or to clinic staff.");
    }

    private List<ResetRequestDto> pendingFor(java.util.function.Predicate<User> allowed) {
        return requests.findByStatusOrderByRequestedAtAsc(PasswordResetRequest.PENDING).stream()
                .filter(r -> allowed.test(r.getUser()))
                .map(this::toDto)
                .toList();
    }

    private ResetResult resetFor(User me, Long id, java.util.function.Predicate<User> allowed, String forbidden) {
        PasswordResetRequest request = requests.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Request not found."));
        if (!PasswordResetRequest.PENDING.equals(request.getStatus())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "This request was already handled.");
        }
        User account = request.getUser();
        if (!allowed.test(account)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, forbidden);
        }
        if (!account.canLogIn(LocalDate.now())) { // the guest has left in the meantime
            request.resolve(null);
            throw new ResponseStatusException(HttpStatus.CONFLICT, "This guest has checked out – the request was closed.");
        }
        String temporary = String.format("%06d", RANDOM.nextInt(1_000_000));
        account.changePassword(passwordEncoder.encode(temporary), true);
        users.save(account);
        request.resolve(me.getId());
        String username = account.isRoomAccount() ? account.getUsername().toUpperCase() : account.getUsername();
        return new ResetResult(username, account.getFullName(), temporary);
    }

    /**
     * Staff accounts: the doctor knows them in person. Phone accounts (employees): the login IS their phone number,
     * and the nurse calls it. Room accounts: the phone number must match the one the hotel gave at check-in, and
     * the check-in date too (one day either way – guests arriving after midnight).
     */
    private boolean provesIdentity(User account, ResetRequestBody r) {
        if (!account.isRoomAccount()) return true;
        if (account.getPatientId() == null || r.checkInDate() == null) return false;
        return patients.findById(account.getPatientId())
                .filter(p -> samePhone(p.getPhone(), r.phone()))
                .filter(p -> p.getArrivalDate() == null || Math.abs(ChronoUnit.DAYS.between(p.getArrivalDate(), r.checkInDate())) <= 1)
                .isPresent();
    }

    /** "+49 151 2233 4455", "0049151…" and "0151 22334455" are the same phone: the last 9 digits are compared. */
    static boolean samePhone(String onRecord, String typed) {
        String a = lastDigits(onRecord);
        String b = lastDigits(typed);
        return a.length() >= 7 && a.equals(b);
    }

    private static String lastDigits(String phone) {
        String digits = phone == null ? "" : phone.replaceAll("\\D", "");
        return digits.length() > 9 ? digits.substring(digits.length() - 9) : digits;
    }

    /** The doctor resets the clinic staff (doctor / nurse) – the hotel resets everything else. */
    static boolean isStaffAccount(User account) {
        return account.getRole() == Role.DOCTOR || account.getRole() == Role.NURSE;
    }

    /**
     * The hotel resets guests and resort employees (role PATIENT). A reception only its own hotel's rooms
     * (room "SR-214" → hotel code "SR"); the central system (no code) every room. Employees: every hotel account.
     */
    static boolean hotelMayReset(String hotelCode, User account) {
        if (account.getRole() != Role.PATIENT) return false;
        if (!account.isRoomAccount() || hotelCode == null) return true;
        return account.getUsername().toUpperCase().startsWith(hotelCode.toUpperCase() + "-");
    }
}
