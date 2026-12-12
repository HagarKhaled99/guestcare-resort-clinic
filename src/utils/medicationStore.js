// =============================================================
//  medicationStore – the SINGLE source of stock for the whole app (owner: Salma).
//  Medications page, Dashboard alerts and the Encounter prescription box all use it.
//  Prescribing calls dispense(): stock goes down, earliest-expiring batch first (FEFO),
//  and every change is written to the stock movements (TA comment 7).
//  With the backend on: syncMedications() loads the stock from /api/medications; receiveStock() and
//  removeBatch() save through the API; a visit's prescriptions are taken out by the backend (one transaction).
// =============================================================
import { getMedicationStatus } from './medicationStatus';
import { apiFetch, isBackendEnabled, notifyDataChanged } from './api';

const KEY = 'resortClinicMedications';
const MOVES_KEY = 'resortClinicStockMovements';

// Type check boxes on the "Add medication" form (TA comment 6)
export const MEDICATION_TYPES = ['Tablet', 'Capsule', 'Syrup', 'Injection', 'Cream/Ointment', 'Inhaler', 'Drops'];

/** "YYYY-MM", n months from today (so the demo data always looks current). */
function monthFromNow(n) {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

const seed = () => [
  { id: 1, name: 'Paracetamol 500mg', type: 'Tablet', minQuantity: 50, batches: [
    { id: 101, batchNumber: 'PAR-001', quantity: 120, expiry: monthFromNow(4) },
    { id: 102, batchNumber: 'PAR-002', quantity: 80, expiry: monthFromNow(18) },
  ] },
  { id: 2, name: 'Ibuprofen 400mg', type: 'Tablet', minQuantity: 40, batches: [
    { id: 201, batchNumber: 'IBU-004', quantity: 18, expiry: monthFromNow(14) },
  ] },
  { id: 3, name: 'Amoxicillin 500mg', type: 'Capsule', minQuantity: 25, batches: [
    { id: 301, batchNumber: 'AMX-002', quantity: 60, expiry: monthFromNow(20) },
  ] },
  { id: 4, name: 'Loperamide 2mg', type: 'Capsule', minQuantity: 20, batches: [
    { id: 401, batchNumber: 'LOP-001', quantity: 60, expiry: monthFromNow(1) },
  ] },
  { id: 5, name: 'Hydrocortisone Cream 1%', type: 'Cream/Ointment', minQuantity: 5, batches: [
    { id: 501, batchNumber: 'HYD-003', quantity: 14, expiry: monthFromNow(-1) },
  ] },
  { id: 6, name: 'Cetirizine 10mg', type: 'Tablet', minQuantity: 30, batches: [
    { id: 601, batchNumber: 'CET-010', quantity: 90, expiry: monthFromNow(24) },
  ] },
  { id: 7, name: 'Salbutamol', type: 'Inhaler', minQuantity: 20, batches: [
    { id: 701, batchNumber: 'SAL-005', quantity: 15, expiry: monthFromNow(16) },
  ] },
  { id: 8, name: 'Oral Rehydration Salts', type: 'Syrup', minQuantity: 30, batches: [
    { id: 801, batchNumber: 'ORS-007', quantity: 8, expiry: monthFromNow(22) },
  ] },
];

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (Array.isArray(saved)) return saved;
  } catch {
    // fall back to the demo data
  }
  return seed();
}

function save(list) {
  localStorage.setItem(KEY, JSON.stringify(list));
}

function loadMoves() {
  try {
    const saved = JSON.parse(localStorage.getItem(MOVES_KEY));
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

function recordMove(move) {
  const moves = loadMoves();
  moves.unshift({ id: Date.now() + Math.random(), at: new Date().toISOString(), ...move });
  localStorage.setItem(MOVES_KEY, JSON.stringify(moves));
}

const nextId = (items) => Math.max(0, ...items.map((i) => Number(i.id) || 0)) + 1;
const total = (med) => med.batches.reduce((sum, b) => sum + Number(b.quantity), 0);
const isExpired = (batch, today) => getMedicationStatus({ expiry: batch.expiry, quantity: 1, minQuantity: 0 }, today) === 'Expired';
const byExpiry = (a, b) => a.expiry.localeCompare(b.expiry);

export function getMedications() {
  return load();
}

export function getMedication(id) {
  return load().find((m) => String(m.id) === String(id)) || null;
}

export const getTotalStock = (medicationId) => {
  const med = getMedication(medicationId);
  return med ? total(med) : 0;
};

/** Units that can still be dispensed (not expired). */
export function getUsableStock(medicationId, today = new Date()) {
  const med = getMedication(medicationId);
  if (!med) return 0;
  return med.batches.filter((b) => !isExpired(b, today)).reduce((sum, b) => sum + Number(b.quantity), 0);
}

/** One row per batch for the stock table. Low stock is judged on the medicine's TOTAL. */
export function getInventoryRows(today = new Date()) {
  return load().flatMap((med) =>
    [...med.batches].sort(byExpiry).map((b) => ({
      id: b.id,
      medicationId: med.id,
      name: med.name,
      type: med.type,
      batch: b.batchNumber,
      quantity: b.quantity,
      totalQuantity: total(med),
      minQuantity: med.minQuantity,
      expiry: b.expiry,
      status: getMedicationStatus({ expiry: b.expiry, quantity: total(med), minQuantity: med.minQuantity }, today),
    }))
  );
}

/** For the prescription box: in stock and not expired, with the quantity left (TA comments 7 and 9). */
export function getAvailableMedications(today = new Date()) {
  return load()
    .map((m) => ({ id: m.id, name: m.name, type: m.type, available: getUsableStock(m.id, today) }))
    .filter((m) => m.available > 0)
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Existing batch numbers of a medicine (by name) – the batch check boxes on the form. */
export function getBatchesFor(name) {
  const med = load().find((m) => m.name.toLowerCase() === String(name).trim().toLowerCase());
  return med ? [...med.batches].sort(byExpiry) : [];
}

/**
 * Receive stock. Same name -> the existing medicine; existing batch -> quantity added to it.
 * Returns { ok, message }.
 */
/** The checks of the "Add stock" form (the same in demo mode and with the backend). */
function checkStock({ name, type, batchNumber, quantity, expiry }) {
  const qty = Number(quantity);
  if (!String(name || '').trim()) return 'Enter the medication name.';
  if (!MEDICATION_TYPES.includes(type)) return 'Tick one medication type.';
  if (!String(batchNumber || '').trim()) return 'Choose a batch or enter a new batch number.';
  if (!Number.isInteger(qty) || qty < 1) return 'Quantity must be at least 1.';
  if (!/^\d{4}-\d{2}$/.test(expiry || '')) return 'Enter the expiry month.';
  return '';
}

export function addStock({ name, type, batchNumber, quantity, minQuantity, expiry, user }) {
  const cleanName = String(name || '').trim();
  const cleanBatch = String(batchNumber || '').trim();
  const qty = Number(quantity);
  const problem = checkStock({ name, type, batchNumber, quantity, expiry });
  if (problem) return { ok: false, message: problem };

  const list = load();
  let med = list.find((m) => m.name.toLowerCase() === cleanName.toLowerCase());
  if (!med) {
    med = { id: nextId(list), name: cleanName, type, minQuantity: Number(minQuantity) || 20, batches: [] };
    list.push(med);
  } else if (minQuantity !== '' && minQuantity !== undefined) {
    med.minQuantity = Number(minQuantity);
  }

  let batch = med.batches.find((b) => b.batchNumber.toLowerCase() === cleanBatch.toLowerCase());
  if (batch && batch.expiry !== expiry) {
    return { ok: false, message: `Batch ${batch.batchNumber} already exists with expiry ${batch.expiry}.` };
  }
  if (!batch) {
    batch = { id: nextId(list.flatMap((m) => m.batches)), batchNumber: cleanBatch, quantity: 0, expiry };
    med.batches.push(batch);
  }
  batch.quantity += qty;
  save(list);
  recordMove({ type: 'RECEIVED', medication: med.name, batchNumber: batch.batchNumber, quantity: qty, user });
  return { ok: true, message: `${qty} units of ${med.name} (${batch.batchNumber}) added.` };
}

/**
 * Takes `quantity` units out of stock: earliest-expiring batch first, expired batches skipped.
 * Returns { ok: true, taken: [{ batchNumber, quantity }] } or { ok: false, message } (nothing changed).
 */
export function dispense(medicationId, quantity, { user, encounterId } = {}, today = new Date()) {
  const qty = Number(quantity);
  const list = load();
  const med = list.find((m) => String(m.id) === String(medicationId));
  if (!med) return { ok: false, message: 'Unknown medication.' };
  if (!Number.isInteger(qty) || qty < 1) return { ok: false, message: 'Quantity must be at least 1.' };

  const usable = med.batches.filter((b) => !isExpired(b, today) && b.quantity > 0).sort(byExpiry);
  const available = usable.reduce((sum, b) => sum + b.quantity, 0);
  if (available < qty) {
    return { ok: false, message: `Not enough ${med.name}: ${available} left, ${qty} prescribed.` };
  }

  const taken = [];
  let remaining = qty;
  for (const batch of usable) {
    if (remaining === 0) break;
    const take = Math.min(remaining, batch.quantity);
    batch.quantity -= take;
    remaining -= take;
    taken.push({ batchNumber: batch.batchNumber, quantity: take });
  }
  save(list);
  taken.forEach((t) =>
    recordMove({ type: 'DISPENSED', medication: med.name, batchNumber: t.batchNumber, quantity: -t.quantity, user, encounterId })
  );
  return { ok: true, taken };
}

/** Removes a whole batch from stock (e.g. disposed because expired). Stock never goes below zero. */
export function disposeBatch(batchId, { user, reason = 'Disposed' } = {}) {
  const list = load();
  const med = list.find((m) => m.batches.some((b) => String(b.id) === String(batchId)));
  if (!med) return { ok: false, message: 'Unknown batch.' };
  const batch = med.batches.find((b) => String(b.id) === String(batchId));
  med.batches = med.batches.filter((b) => b !== batch);
  const cleaned = list.filter((m) => m.batches.length > 0 || m !== med);
  save(cleaned);
  recordMove({ type: 'ADJUSTED', medication: med.name, batchNumber: batch.batchNumber, quantity: -batch.quantity, user, note: reason });
  return { ok: true, message: `Batch ${batch.batchNumber} of ${med.name} removed.` };
}

export function getStockMovements() {
  return loadMoves();
}

/** Expired, expiring within 6 months and low-stock medicines – for the Dashboard. */
export function getMedicationAlerts(today = new Date()) {
  const order = { Expired: 0, 'Expiring Soon': 1, 'Low Stock': 2 };
  const seenLow = new Set();
  return getInventoryRows(today)
    .filter((row) => row.status !== 'Valid' && row.quantity > 0)
    .filter((row) => {
      if (row.status !== 'Low Stock') return true;
      if (seenLow.has(row.medicationId)) return false; // one low-stock alert per medicine
      seenLow.add(row.medicationId);
      return true;
    })
    .sort((a, b) => order[a.status] - order[b.status]);
}

// ---------- Database (only when the backend is on) ----------
const medicationFromApi = (d) => ({
  id: d.id, name: d.name, type: d.type, minQuantity: d.minQuantity,
  batches: (d.batches || []).map((b) => ({
    id: b.id, batchNumber: b.batchNumber, quantity: b.quantity, expiry: String(b.expiryDate || '').slice(0, 7),
  })),
});

const movementFromApi = (d) => ({
  id: d.id, at: d.createdAt, type: d.type, medication: d.medication, batchNumber: d.batchNumber,
  quantity: d.quantity, note: d.note || '', encounterId: null,
});

/** Loads the stock and the stock movements from the database into this copy. */
export async function syncMedications() {
  if (!isBackendEnabled()) return false;
  const [medications, movements] = await Promise.all([
    apiFetch('/api/medications'), apiFetch('/api/medications/movements'),
  ]);
  save(medications.map(medicationFromApi));
  localStorage.setItem(MOVES_KEY, JSON.stringify(movements.map(movementFromApi)));
  notifyDataChanged();
  return true;
}

/**
 * "Add stock" form: saved in the database when the backend is on (POST /api/medications, nurse only),
 * otherwise in this browser. Returns { ok, message } like addStock().
 */
export async function receiveStock(form) {
  if (!isBackendEnabled()) return addStock(form);
  const problem = checkStock(form);
  if (problem) return { ok: false, message: problem };
  const known = getBatchesFor(form.name).find((b) => b.batchNumber.toLowerCase() === String(form.batchNumber).trim().toLowerCase());
  if (known && known.expiry !== form.expiry) {
    return { ok: false, message: `Batch ${known.batchNumber} already exists with expiry ${known.expiry}.` };
  }
  try {
    await apiFetch('/api/medications', {
      method: 'POST',
      body: {
        name: form.name.trim(), type: form.type, batchNumber: form.batchNumber.trim(), quantity: Number(form.quantity),
        minQuantity: form.minQuantity === '' || form.minQuantity === undefined ? null : Number(form.minQuantity),
        expiry: form.expiry,
      },
    });
    await syncMedications();
  } catch (error) {
    return { ok: false, message: error.message };
  }
  return { ok: true, message: `${Number(form.quantity)} units of ${form.name.trim()} (${form.batchNumber.trim()}) added.` };
}

/** Removes a whole batch: in the database a stock adjustment of minus its quantity. Returns { ok, message }. */
export async function removeBatch(batchId, { user, reason = 'Disposed' } = {}) {
  if (!isBackendEnabled()) return disposeBatch(batchId, { user, reason });
  const med = load().find((m) => m.batches.some((b) => String(b.id) === String(batchId)));
  if (!med) return { ok: false, message: 'Unknown batch.' };
  const batch = med.batches.find((b) => String(b.id) === String(batchId));
  try {
    if (batch.quantity > 0) {
      await apiFetch(`/api/medications/batches/${batchId}/adjust`, {
        method: 'POST', body: { quantityChange: -batch.quantity, reason },
      });
    }
    await syncMedications();
  } catch (error) {
    return { ok: false, message: error.message };
  }
  return { ok: true, message: `Batch ${batch.batchNumber} of ${med.name} removed.` };
}
