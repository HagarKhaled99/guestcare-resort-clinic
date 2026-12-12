package com.resortclinic.backend.hotel;

import java.util.Map;
import java.util.Optional;

/**
 * The hotels of the resort that send their guests to the clinic. The first letters of a room ID are the
 * hotel code: SR-214 = Sunrise Resort, room 214. Same names as the patient form (PLACES_OF_STAY in React).
 */
public final class Hotels {

    public static final Map<String, String> NAMES = Map.of(
            "SR", "Sunrise Resort",
            "CB", "Coral Bay Hotel",
            "DR", "Desert Rose Hotel");

    private Hotels() {
    }

    /** "SR-214" → "Sunrise Resort". */
    public static Optional<String> nameOf(String roomId) {
        int dash = roomId.indexOf('-');
        return dash < 0 ? Optional.empty() : Optional.ofNullable(NAMES.get(roomId.substring(0, dash).toUpperCase()));
    }

    /** "SR-214" → "214". */
    public static String roomNumber(String roomId) {
        return roomId.substring(roomId.indexOf('-') + 1);
    }
}
