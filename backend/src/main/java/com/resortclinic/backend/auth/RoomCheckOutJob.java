package com.resortclinic.backend.auth;

import java.time.LocalDate;

import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.transaction.annotation.Transactional;

import com.resortclinic.backend.stay.StayService;
import com.resortclinic.backend.user.User;
import com.resortclinic.backend.user.UserRepository;

/**
 * Automatic check-out: every night at 00:05 the room accounts of guests whose departure day has passed are
 * deactivated, their guest link is reset to NULL, the stay is closed as AUTOMATIC (guest_stays) and a password
 * request still waiting is closed. (Login already refuses them from the next day on –
 * see User.canLogIn – this job also clears the data.)
 */
@Configuration
@EnableScheduling
public class RoomCheckOutJob {

    private final UserRepository users;
    private final PasswordResetRequestRepository resetRequests;
    private final StayService stays;

    public RoomCheckOutJob(UserRepository users, PasswordResetRequestRepository resetRequests, StayService stays) {
        this.users = users;
        this.resetRequests = resetRequests;
        this.stays = stays;
    }

    @Scheduled(cron = "0 5 0 * * *")
    @Transactional
    public void nightly() {
        checkOutExpired(LocalDate.now());
    }

    /** Returns how many rooms were checked out. */
    @Transactional
    public int checkOutExpired(LocalDate today) {
        var expired = users.findByActiveTrueAndCheckOutDateBefore(today);
        expired.forEach(room -> {
            stays.close(room, true);
            room.checkOut();
            resetRequests.closePendingFor(room.getId());
        });
        users.saveAll(expired);
        return expired.size();
    }
}
