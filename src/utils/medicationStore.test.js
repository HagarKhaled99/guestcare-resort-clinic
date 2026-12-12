import {
  addStock, dispense, getMedication, getTotalStock, getAvailableMedications, getBatchesFor,
  getStockMovements, getMedicationAlerts, disposeBatch, getInventoryRows,
  getMedications, syncMedications, receiveStock, removeBatch,
} from './medicationStore';
import fakeBackend from './fakeBackend';

beforeEach(() => localStorage.clear());

const futureMonth = (n) => {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

test('a new medicine needs one ticked type', () => {
  const result = addStock({ name: 'X', type: '', batchNumber: 'X-1', quantity: 5, expiry: futureMonth(12) });
  expect(result.ok).toBe(false);
  expect(result.message).toMatch(/type/i);
});

test('adding an existing batch increases its quantity', () => {
  const before = getTotalStock(2);
  const batch = getBatchesFor('Ibuprofen 400mg')[0];
  const result = addStock({ name: 'ibuprofen 400mg', type: 'Tablet', batchNumber: batch.batchNumber, quantity: 10, expiry: batch.expiry });
  expect(result.ok).toBe(true);
  expect(getTotalStock(2)).toBe(before + 10);
  expect(getBatchesFor('Ibuprofen 400mg')).toHaveLength(1);
});

test('a new batch number creates a second batch of the same medicine', () => {
  addStock({ name: 'Ibuprofen 400mg', type: 'Tablet', batchNumber: 'IBU-NEW', quantity: 30, expiry: futureMonth(30) });
  expect(getBatchesFor('Ibuprofen 400mg').map((b) => b.batchNumber)).toContain('IBU-NEW');
});

test('dispense takes the earliest-expiring batch first (FEFO)', () => {
  // Paracetamol: PAR-001 (120, expires sooner) and PAR-002 (80)
  const result = dispense(1, 125, { user: 'Dr. Mena', encounterId: 9 });
  expect(result.ok).toBe(true);
  expect(result.taken).toEqual([
    { batchNumber: 'PAR-001', quantity: 120 },
    { batchNumber: 'PAR-002', quantity: 5 },
  ]);
  expect(getTotalStock(1)).toBe(75);
  expect(getStockMovements().filter((m) => m.type === 'DISPENSED')).toHaveLength(2);
});

test('dispense is refused when stock is not enough, and nothing changes', () => {
  const before = getTotalStock(2);
  const result = dispense(2, before + 1);
  expect(result.ok).toBe(false);
  expect(getTotalStock(2)).toBe(before);
});

test('expired batches are never dispensed or offered for prescription', () => {
  // Hydrocortisone (id 5) only has an expired batch
  expect(dispense(5, 1).ok).toBe(false);
  expect(getAvailableMedications().some((m) => m.id === 5)).toBe(false);
  expect(getAvailableMedications().find((m) => m.id === 1).available).toBe(200);
});

test('alerts list expired, expiring soon and low stock', () => {
  const statuses = getMedicationAlerts().map((a) => a.status);
  expect(statuses).toEqual(expect.arrayContaining(['Expired', 'Expiring Soon', 'Low Stock']));
});

test('disposing a batch records an ADJUSTED movement', () => {
  const row = getInventoryRows().find((r) => r.batch === 'HYD-003');
  expect(disposeBatch(row.id, { user: 'Nurse Mona Ali' }).ok).toBe(true);
  expect(getMedication(5)).toBeNull();
  expect(getStockMovements()[0]).toEqual(expect.objectContaining({ type: 'ADJUSTED', quantity: -14 }));
});

// ---------- Backend on: the database is the source ----------
describe('with the backend', () => {
  let api;
  afterEach(() => api.stop());
  const ibuprofen = {
    id: 12, name: 'Ibuprofen 400mg', type: 'Tablet', minQuantity: 40, totalQuantity: 18, status: 'Low Stock',
    batches: [{ id: 120, batchNumber: 'IBU-004', quantity: 18, expiryDate: '2027-05-31', status: 'Low Stock' }],
  };
  const movement = { id: 1, medication: 'Ibuprofen 400mg', batchNumber: 'IBU-004', type: 'RECEIVED', quantity: 18, userId: 2, prescriptionId: null, note: null, createdAt: '2026-12-01T09:00:00' };

  test('syncMedications loads stock and movements; expiry becomes the month', async () => {
    api = fakeBackend({ 'GET /api/medications': [ibuprofen], 'GET /api/medications/movements': [movement] });
    await syncMedications();
    expect(getMedications()).toEqual([expect.objectContaining({ id: 12, batches: [expect.objectContaining({ expiry: '2027-05', quantity: 18 })] })]);
    expect(getStockMovements()[0]).toEqual(expect.objectContaining({ type: 'RECEIVED', quantity: 18 }));
  });

  test('receiveStock posts to /api/medications and reloads the stock', async () => {
    let stock = [ibuprofen];
    api = fakeBackend({
      'GET /api/medications': () => stock,
      'GET /api/medications/movements': [],
      'POST /api/medications': (body) => {
        stock = [{ ...ibuprofen, batches: [{ ...ibuprofen.batches[0], quantity: 18 + body.quantity }] }];
        return stock[0];
      },
    });
    await syncMedications();
    const result = await receiveStock({ name: 'Ibuprofen 400mg', type: 'Tablet', batchNumber: 'IBU-004', quantity: '12', minQuantity: '', expiry: '2027-05' });
    expect(result).toEqual({ ok: true, message: '12 units of Ibuprofen 400mg (IBU-004) added.' });
    expect(api.calls).toContainEqual(expect.objectContaining({
      method: 'POST', path: '/api/medications',
      body: { name: 'Ibuprofen 400mg', type: 'Tablet', batchNumber: 'IBU-004', quantity: 12, minQuantity: null, expiry: '2027-05' },
    }));
    expect(getTotalStock(12)).toBe(30);
  });

  test('removeBatch sends a minus adjustment; the form checks run before any call', async () => {
    api = fakeBackend({ 'GET /api/medications': [ibuprofen], 'GET /api/medications/movements': [], 'POST /api/medications/batches/120/adjust': {} });
    await syncMedications();
    expect((await receiveStock({ name: 'X', type: 'Tablet', batchNumber: 'B', quantity: '0', expiry: '2027-01' })).message).toMatch(/at least 1/);
    expect((await removeBatch(120, { reason: 'Disposed (expired)' })).ok).toBe(true);
    expect(api.calls).toContainEqual(expect.objectContaining({
      path: '/api/medications/batches/120/adjust', body: { quantityChange: -18, reason: 'Disposed (expired)' },
    }));
  });
});
