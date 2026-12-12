package com.resortclinic.backend.auth;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface PasswordResetRequestRepository extends JpaRepository<PasswordResetRequest, Long> {

    List<PasswordResetRequest> findByStatusOrderByRequestedAtAsc(String status);

    boolean existsByUserIdAndStatus(Long userId, String status);

    /**
     * The guest of the room changes (check-in or check-out): a request still waiting was made by the guest
     * who left, so it is closed – the nurse can never hand the next guest's room to the person who left.
     * Closed = DONE without a staff member (resolved_by stays NULL).
     */
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("update PasswordResetRequest r set r.status = 'DONE', r.resolvedAt = CURRENT_TIMESTAMP "
            + "where r.user.id = :userId and r.status = 'PENDING'")
    int closePendingFor(@Param("userId") Long userId);
}
