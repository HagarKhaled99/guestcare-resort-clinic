package com.resortclinic.backend.support;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestComponent;

import com.resortclinic.backend.auth.TokenService;
import com.resortclinic.backend.user.Role;
import com.resortclinic.backend.user.User;

/**
 * Shared test helper (owner: Hagar): makes an "Authorization" header value for the demo users.
 * The doctor and nurse exist in the database (Flyway V2), so endpoints that look up the
 * current user work. Usage in a test class:
 *
 *   @SpringBootTest @AutoConfigureMockMvc @Import(TestTokens.class)
 *   ...
 *   @Autowired TestTokens tokens;
 *   mockMvc.perform(get("/api/patients").header("Authorization", tokens.doctor()))
 */
@TestComponent
public class TestTokens {

    @Autowired
    private TokenService tokenService;

    public String doctor() {
        return bearer("doctor", "Dr. Mena", Role.DOCTOR);
    }

    public String nurse() {
        return bearer("nurse", "Nurse Mona Ali", Role.NURSE);
    }

    /** The hotels' system account (Flyway V12). */
    public String hotel() {
        return bearer("hotel", "Hotel front desk", Role.HOTEL);
    }

    /** A token for any username/role (the user must exist in the database if the endpoint looks it up). */
    public String bearer(String username, String fullName, Role role) {
        return "Bearer " + tokenService.createToken(new User(fullName, username, "-", role));
    }
}
