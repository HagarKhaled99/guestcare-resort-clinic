import { encounterFromApi, encounterToApi, getEncounters, submitEncounter, syncEncounters } from './encounterStore';
import fakeBackend from './fakeBackend';

beforeEach(() => localStorage.clear());

const fromDatabase = {
  id: 7, patientId: 1, doctorId: 1, visitDateTime: '2026-12-04T10:15:30', classification: 'Skin & Allergy',
  complaint: 'Sunburn', history: 'Onset: Today', examination: null, diagnosis: 'Sunburn', diagnosisStatus: 'CONFIRMED',
  treatment: 'Cool compress', instructions: 'Avoid sun exposure', notes: 'Investigations: None\nManagement: Home',
  vitalSigns: { temperature: 37.8, systolic: 120, diastolic: 80, pulse: 88, respiratoryRate: null, spo2: 98, weight: null },
  vitalSignWarnings: [], prescriptions: [{ id: 1, medicationId: 6, medicationName: 'Cetirizine 10mg', quantity: 10, dose: '10 mg', frequency: '1x daily', durationDays: 10 }],
  fromFollowUpId: null, plannedFollowUpId: 31, warnings: [],
};

test('a visit from the database gets the page shape (date, time, vitals, prescriptions, notes)', () => {
  expect(encounterFromApi(fromDatabase)).toEqual(expect.objectContaining({
    id: 7, date: '2026-12-04', time: '10:15', diagnosisStatus: 'Confirmed',
    vitals: { temperature: '37.8', systolic: '120', diastolic: '80', pulse: '88', oxygenSaturation: '98' },
    prescriptions: [{ medicationId: 6, name: 'Cetirizine 10mg', quantity: 10, dose: '10 mg', frequency: '1x daily', durationDays: 10 }],
    investigation: 'None', disposition: 'Home', plannedFollowUpId: 31,
  }));
});

test('the page visit becomes the backend request (no vitals -> null, empty fields -> null)', () => {
  const request = encounterToApi(
    { patientId: '1', complaint: 'Fever', classification: 'Respiratory', diagnosis: 'Pharyngitis', diagnosisStatus: 'Provisional',
      vitals: {}, treatment: '', investigation: 'Throat swab', disposition: '',
      prescriptions: [{ medicationId: 1, name: 'Paracetamol 500mg', quantity: 12, dose: '', frequency: '3x daily', durationDays: '' }] },
    { followUp: { date: '2026-12-06', time: '10:00', reason: 'Re-check' }, fromFollowUpId: '4' },
  );
  expect(request).toEqual(expect.objectContaining({
    patientId: 1, diagnosisStatus: 'PROVISIONAL', treatment: null, vitalSigns: null, notes: 'Investigations: Throat swab',
    prescriptions: [{ medicationId: 1, quantity: 12, dose: null, frequency: '3x daily', durationDays: null }],
    followUp: { date: '2026-12-06', time: '10:00', reason: 'Re-check' }, fromFollowUpId: 4,
  }));
});

describe('with the backend', () => {
  let api;
  afterEach(() => api.stop());

  test('syncEncounters loads the visits; submitEncounter saves one and puts it first', async () => {
    api = fakeBackend({
      'GET /api/encounters': [fromDatabase],
      'POST /api/encounters': (body) => ({ ...fromDatabase, id: 8, complaint: body.complaint, visitDateTime: '2026-12-04T11:00:00' }),
    });
    await syncEncounters();
    expect(getEncounters().map((e) => e.id)).toEqual([7]);
    const saved = await submitEncounter({ patientId: 1, complaint: 'Headache', classification: 'Other', diagnosis: 'Tension headache', prescriptions: [] });
    expect(saved.id).toBe(8);
    expect(getEncounters().map((e) => e.id)).toEqual([8, 7]);
  });

  test('not enough stock: the backend refuses and nothing is saved here', async () => {
    api = fakeBackend({ 'GET /api/encounters': [], 'POST /api/encounters': { status: 409, message: 'Not enough Cetirizine 10mg in stock.' } });
    await syncEncounters();
    await expect(submitEncounter({ patientId: 1, complaint: 'x', classification: 'Other', diagnosis: 'y' })).rejects.toThrow('Not enough');
    expect(getEncounters()).toEqual([]);
  });
});
