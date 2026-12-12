package com.resortclinic.backend.user;

import org.springframework.http.HttpStatus;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

/**
 * Finds the logged-in user from the JWT token.
 * Every module uses this, e.g. to store "reported_by" or "user_id".
 *
 * Usage in a controller:  public X create(@AuthenticationPrincipal Jwt jwt) { User me = currentUser.require(jwt); }
 */
@Service
public class CurrentUserService {

    private final UserRepository users;

    public CurrentUserService(UserRepository users) {
        this.users = users;
    }

    public User require(Jwt jwt) {
        if (jwt == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        }
        return users.findByUsername(jwt.getSubject())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Unknown user."));
    }

    /** For PATIENT users: the id of their own patient record (403 if the account is not linked). */
    public Long requirePatientId(Jwt jwt) {
        User user = require(jwt);
        if (user.getRole() != Role.PATIENT || user.getPatientId() == null) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "This is not a patient account.");
        }
        return user.getPatientId();
    }
}
