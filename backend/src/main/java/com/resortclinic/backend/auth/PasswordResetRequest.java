package com.resortclinic.backend.auth;

import java.time.LocalDateTime;

import com.resortclinic.backend.user.User;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

/** "I forgot my password" – waits until the doctor or the nurse resets it (table password_reset_requests, V11). */
@Entity
@Table(name = "password_reset_requests")
public class PasswordResetRequest {

    public static final String PENDING = "PENDING";
    public static final String DONE = "DONE";

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.EAGER, optional = false)
    @JoinColumn(name = "user_id")
    private User user;

    @Column(nullable = false)
    private String status = PENDING;

    @Column(name = "requested_at", nullable = false)
    private LocalDateTime requestedAt = LocalDateTime.now();

    @Column(name = "resolved_by")
    private Long resolvedBy;

    @Column(name = "resolved_at")
    private LocalDateTime resolvedAt;

    protected PasswordResetRequest() {
        // for JPA
    }

    public PasswordResetRequest(User user) {
        this.user = user;
    }

    public void resolve(Long staffId) {
        this.status = DONE;
        this.resolvedBy = staffId;
        this.resolvedAt = LocalDateTime.now();
    }

    public Long getId() { return id; }
    public User getUser() { return user; }
    public String getStatus() { return status; }
    public LocalDateTime getRequestedAt() { return requestedAt; }
    public Long getResolvedBy() { return resolvedBy; }
    public LocalDateTime getResolvedAt() { return resolvedAt; }
}
