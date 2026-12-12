package com.resortclinic.backend.encounter;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.OneToOne;
import jakarta.persistence.Table;

/** Vital signs of one encounter (table "vital_signs"). All values are optional. */
@Entity
@Table(name = "vital_signs")
public class VitalSigns {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @OneToOne(optional = false)
    @JoinColumn(name = "encounter_id")
    private Encounter encounter;

    private BigDecimal temperature;
    private Integer systolic;
    private Integer diastolic;
    private Integer pulse;

    @Column(name = "respiratory_rate")
    private Integer respiratoryRate;

    private Integer spo2;
    private BigDecimal weight;

    protected VitalSigns() {
        // for JPA
    }

    public VitalSigns(Encounter encounter) {
        this.encounter = encounter;
    }

    public void update(EncounterDtos.VitalSignsDto v) {
        this.temperature = v.temperature();
        this.systolic = v.systolic();
        this.diastolic = v.diastolic();
        this.pulse = v.pulse();
        this.respiratoryRate = v.respiratoryRate();
        this.spo2 = v.spo2();
        this.weight = v.weight();
    }

    /** Same warnings as the React form: fever, low SpO2, abnormal blood pressure or pulse. */
    public List<String> warnings() {
        List<String> w = new ArrayList<>();
        if (temperature != null && temperature.compareTo(new BigDecimal("38.0")) >= 0) w.add("Fever");
        if (spo2 != null && spo2 < 94) w.add("Low oxygen saturation");
        if ((systolic != null && (systolic >= 140 || systolic < 90)) || (diastolic != null && diastolic >= 90)) {
            w.add("Abnormal blood pressure");
        }
        if (pulse != null && (pulse > 100 || pulse < 50)) w.add("Abnormal pulse");
        return w;
    }

    public EncounterDtos.VitalSignsDto toDto() {
        return new EncounterDtos.VitalSignsDto(temperature, systolic, diastolic, pulse, respiratoryRate, spo2, weight);
    }
}
