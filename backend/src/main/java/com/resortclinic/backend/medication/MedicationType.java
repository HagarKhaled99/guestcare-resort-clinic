package com.resortclinic.backend.medication;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;

/** The type check boxes on the "Add medication" form (TA comment 6). */
public enum MedicationType {
    TABLET("Tablet"),
    CAPSULE("Capsule"),
    SYRUP("Syrup"),
    INJECTION("Injection"),
    CREAM_OINTMENT("Cream/Ointment"),
    INHALER("Inhaler"),
    DROPS("Drops");

    private final String label;

    MedicationType(String label) {
        this.label = label;
    }

    /** The API sends and receives the label, e.g. "Cream/Ointment". */
    @JsonValue
    public String label() {
        return label;
    }

    @JsonCreator
    public static MedicationType from(String value) {
        for (MedicationType t : values()) {
            if (t.label.equalsIgnoreCase(value.trim()) || t.name().equalsIgnoreCase(value.trim())) {
                return t;
            }
        }
        throw new IllegalArgumentException("Unknown medication type: " + value);
    }
}
