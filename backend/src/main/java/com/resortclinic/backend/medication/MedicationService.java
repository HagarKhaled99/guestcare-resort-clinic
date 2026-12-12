package com.resortclinic.backend.medication;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.resortclinic.backend.medication.MedicationDtos.AlertDto;
import com.resortclinic.backend.medication.MedicationDtos.AvailableDto;
import com.resortclinic.backend.medication.MedicationDtos.DispensedPortion;
import com.resortclinic.backend.medication.MedicationDtos.MedicationDto;
import com.resortclinic.backend.medication.MedicationDtos.ReceiveRequest;

/**
 * The single source of stock for the whole system (Medications page, Dashboard, Encounter).
 * Other modules call {@link #dispense} – nobody changes a batch quantity directly.
 */
@Service
public class MedicationService {

    private final MedicationRepository medications;
    private final MedicationBatchRepository batches;
    private final StockMovementRepository movements;

    public MedicationService(MedicationRepository medications,
                             MedicationBatchRepository batches,
                             StockMovementRepository movements) {
        this.medications = medications;
        this.batches = batches;
        this.movements = movements;
    }

    @Transactional(readOnly = true)
    public List<MedicationDto> list(LocalDate today) {
        return medications.findAllWithBatches().stream().map(m -> MedicationDto.from(m, today)).toList();
    }

    @Transactional(readOnly = true)
    public Medication get(Long id) {
        return medications.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Medication " + id + " not found."));
    }

    /** Medicines that can be prescribed today: not expired, quantity left > 0. */
    @Transactional(readOnly = true)
    public List<AvailableDto> available(LocalDate today) {
        return medications.findAllWithBatches().stream()
                .map(m -> new AvailableDto(m.getId(), m.getName(), m.getType().label(), usable(m, today)))
                .filter(a -> a.available() > 0)
                .toList();
    }

    /** Receive stock: new medicine, new batch of an existing medicine, or more units of an existing batch. */
    @Transactional
    public Medication receive(ReceiveRequest r, Long userId) {
        String name = r.name().trim();
        Medication medication = medications.findByNameIgnoreCase(name)
                .orElseGet(() -> medications.save(new Medication(name, r.type(),
                        r.minQuantity() == null ? 20 : r.minQuantity())));
        if (r.minQuantity() != null) {
            medication.setMinQuantity(r.minQuantity());
        }

        String batchNumber = r.batchNumber().trim();
        MedicationBatch batch = medication.getBatches().stream()
                .filter(b -> b.getBatchNumber().equalsIgnoreCase(batchNumber))
                .findFirst()
                .orElse(null);

        if (batch == null) {
            batch = new MedicationBatch(medication, batchNumber, 0, r.expiryDate());
            medication.addBatch(batch);
            batch = batches.save(batch);
        } else if (!batch.getExpiryDate().equals(r.expiryDate())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Batch " + batchNumber + " already exists with expiry " + batch.getExpiryDate() + ".");
        }

        batch.change(r.quantity());
        movements.save(new StockMovement(batch, StockMovement.Type.RECEIVED, r.quantity(), userId, null, "Received"));
        return medication;
    }

    /** Manual correction (broken, lost, disposed because expired …). */
    @Transactional
    public MedicationBatch adjust(Long batchId, int quantityChange, String reason, Long userId) {
        MedicationBatch batch = batches.findById(batchId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Batch " + batchId + " not found."));
        batch.change(quantityChange);
        movements.save(new StockMovement(batch, StockMovement.Type.ADJUSTED, quantityChange, userId, null, reason));
        return batch;
    }

    /**
     * Takes {@code quantity} units of a medicine out of stock, earliest-expiring batch first (FEFO),
     * skipping expired batches, and records a DISPENSED movement per batch.
     * Called by the encounter module when an encounter with a prescription is saved (TA comment 7).
     *
     * @throws ResponseStatusException 409 if there is not enough non-expired stock (nothing is changed)
     */
    @Transactional
    public List<DispensedPortion> dispense(Long medicationId, int quantity, Long userId, Long prescriptionId,
                                           LocalDate today) {
        if (quantity <= 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Quantity must be at least 1.");
        }
        Medication medication = get(medicationId);
        int usable = usable(medication, today);
        if (usable < quantity) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Not enough " + medication.getName() + " in stock: " + usable + " left, " + quantity + " prescribed.");
        }

        List<DispensedPortion> taken = new ArrayList<>();
        int remaining = quantity;
        for (MedicationBatch batch : medication.batchesByExpiry()) {
            if (remaining == 0) break;
            if (batch.isExpired(today) || batch.getQuantity() == 0) continue;
            int take = Math.min(remaining, batch.getQuantity());
            batch.change(-take);
            movements.save(new StockMovement(batch, StockMovement.Type.DISPENSED, -take, userId, prescriptionId,
                    "Prescription"));
            taken.add(new DispensedPortion(batch.getId(), batch.getBatchNumber(), take));
            remaining -= take;
        }
        return taken;
    }

    /** Expired, expiring within 6 months, and low-stock medicines (Dashboard + Medications page). */
    @Transactional(readOnly = true)
    public List<AlertDto> alerts(LocalDate today) {
        List<AlertDto> alerts = new ArrayList<>();
        for (Medication m : medications.findAllWithBatches()) {
            int total = m.totalQuantity();
            boolean lowAdded = false;
            for (MedicationBatch b : m.batchesByExpiry()) {
                if (b.getQuantity() == 0) continue;
                String status = MedicationDtos.status(b.getExpiryDate(), total, m.getMinQuantity(), today);
                if ("Low Stock".equals(status)) {
                    if (lowAdded) continue;   // one low-stock alert per medicine is enough
                    lowAdded = true;
                }
                if (!"Valid".equals(status)) {
                    alerts.add(new AlertDto(m.getId(), m.getName(), b.getBatchNumber(), b.getQuantity(),
                            b.getExpiryDate(), status));
                }
            }
        }
        return alerts;
    }

    @Transactional(readOnly = true)
    public List<StockMovement> movements() {
        return movements.findAllNewestFirst();
    }

    private static int usable(Medication m, LocalDate today) {
        return m.getBatches().stream().filter(b -> !b.isExpired(today)).mapToInt(MedicationBatch::getQuantity).sum();
    }
}
