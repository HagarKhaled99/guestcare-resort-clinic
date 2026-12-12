package com.resortclinic.backend.stay;

import java.time.LocalDate;
import java.time.LocalDateTime;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.resortclinic.backend.user.User;

/**
 * Keeps guest_stays in step with the room logins (owner: Hagar). Called by the hotel's check-in / check-out
 * (HotelService) and by the night job (RoomCheckOutJob) – the only places where a guest arrives or leaves.
 */
@Service
public class StayService {

    private final GuestStayRepository stays;

    public StayService(GuestStayRepository stays) {
        this.stays = stays;
    }

    /** Check-in: a stay still open in this room (the guest before left without a check-out) is closed first. */
    @Transactional
    public GuestStay open(User room, Long patientId, String hotel, LocalDate arrival, LocalDate departure) {
        close(room, true);
        return stays.save(new GuestStay(patientId, room.getId(), room.getUsername(), hotel, arrival, departure));
    }

    /** Check-out by the hotel (automatic = false) or by the night job (automatic = true). */
    @Transactional
    public void close(User room, boolean automatic) {
        stays.findFirstByRoomAccountIdAndCheckedOutAtIsNull(room.getId()).ifPresent(stay -> {
            stay.checkOut(LocalDateTime.now(), automatic);
            stays.save(stay);
        });
    }

    @Transactional
    public void changeDeparture(User room, LocalDate departure) {
        stays.findFirstByRoomAccountIdAndCheckedOutAtIsNull(room.getId()).ifPresent(stay -> {
            stay.changePlannedDeparture(departure);
            stays.save(stay);
        });
    }
}
