import { getPatients, getPatient, savePatient, searchPatients, updatePatient, syncPatients, persistPatient } from './patientStore';
import fakeBackend from './fakeBackend';
import { addEncounter, getEncountersForPatient, getEncountersInMonth, updateEncounter } from './encounterStore';
import { allergyWarning, hasAllergy } from './allergyCheck';

beforeEach(() => localStorage.clear());

describe('patientStore', () => {
  test('starts with the demo patients', () => {
    expect(getPatients().length).toBeGreaterThan(0);
    expect(getPatient(1).name).toBe('Anna Müller');
  });

  test('a new patient gets an id and is visible to every page', () => {
    const saved = savePatient({ name: 'Ola Nowak', dateOfBirth: '1990-01-01', nationality: 'Polish', room: '118' });
    expect(saved.id).toBeDefined();
    expect(getPatient(saved.id).name).toBe('Ola Nowak');
  });

  test('age is never stored', () => {
    const saved = savePatient({ name: 'X', dateOfBirth: '1990-01-01', age: 99 });
    expect(getPatient(saved.id).age).toBeUndefined();
  });

  test('editing keeps the id', () => {
    const updated = updatePatient(2, { room: '999' });
    expect(updated.id).toBe(2);
    expect(getPatient(2).room).toBe('999');
  });

  test('search by name, room or nationality', () => {
    expect(searchPatients('german')[0].name).toBe('Anna Müller');
    expect(searchPatients('108')[0].name).toBe('Ivan Petrov');
  });
});

describe('encounterStore', () => {
  test('saved encounters appear in the patient history and the month', () => {
    const e = addEncounter({ patientId: 1, complaint: 'Cough', classification: 'Respiratory', diagnosis: 'URTI' });
    expect(getEncountersForPatient(1).some((x) => x.id === e.id)).toBe(true);
    expect(getEncountersInMonth(e.date.slice(0, 7)).some((x) => x.id === e.id)).toBe(true);
  });

  test('update links a follow-up to the encounter', () => {
    const e = addEncounter({ patientId: 1, complaint: 'Cough', classification: 'Respiratory', diagnosis: 'URTI' });
    expect(updateEncounter(e.id, { followUpId: 7 }).followUpId).toBe(7);
  });
});

describe('allergyCheck', () => {
  test('knows medicine groups', () => {
    expect(allergyWarning('Penicillin', 'Amoxicillin 500mg')).toMatch(/penicillin/i);
    expect(allergyWarning('Aspirin / painkillers', 'Ibuprofen 400mg')).not.toBe('');
    expect(allergyWarning('Penicillin', 'Paracetamol 500mg')).toBe('');
    expect(allergyWarning('None', 'Ibuprofen')).toBe('');
  });

  test('hasAllergy ignores "None"', () => {
    expect(hasAllergy('None')).toBe(false);
    expect(hasAllergy('Peanuts')).toBe(true);
  });
});

// ---------- Backend on: the database is the source ----------
describe('with the backend', () => {
  const anna = {
    id: 41, fullName: 'Anna Müller', dateOfBirth: '1992-03-14', age: 34, sex: 'FEMALE', nationality: 'German',
    phone: '+49 15122334455', address: null, patientType: 'GUEST', placeOfStay: 'Sunrise Resort', room: '214',
    allergies: 'Penicillin', chronicDiseases: null, currentMedicines: null, language: 'de',
    arrivalDate: '2026-12-01', departureDate: '2026-12-08',
  };
  let api;
  afterEach(() => api.stop());

  test('syncPatients loads the list from /api/patients in the shape the pages use', async () => {
    api = fakeBackend({ 'GET /api/patients': [anna] });
    await syncPatients('nurse');
    expect(getPatients()).toEqual([expect.objectContaining({
      id: 41, name: 'Anna Müller', gender: 'Female', patientType: 'Guest', chronicDiseases: '', departureDate: '2026-12-08',
    })]);
  });

  test('a new patient is saved in the database and gets the database id', async () => {
    api = fakeBackend({ 'GET /api/patients': [anna], 'POST /api/patients': (body) => ({ ...anna, ...body, id: 42 }) });
    await syncPatients('nurse');
    const saved = await persistPatient({ name: 'Omar Test', dateOfBirth: '1990-01-01', gender: 'Male', nationality: 'Egyptian', patientType: 'Staff', phone: '' });
    expect(saved.id).toBe(42);
    expect(api.calls).toContainEqual(expect.objectContaining({
      method: 'POST', path: '/api/patients',
      body: expect.objectContaining({ fullName: 'Omar Test', sex: 'MALE', patientType: 'STAFF', phone: null }),
    }));
    expect(getPatient(42).name).toBe('Omar Test');
  });

  test('an edit is sent with PUT; an error from the backend is passed on', async () => {
    api = fakeBackend({
      'GET /api/patients': [anna],
      'PUT /api/patients/41': { status: 400, message: 'Phone must look like +20 1001234567' },
    });
    await syncPatients('nurse');
    await expect(persistPatient({ id: 41, phone: '123' })).rejects.toThrow('Phone must look like');
    expect(getPatient(41).phone).toBe('+49 15122334455'); // nothing changed
  });

  test('a patient loads only her own record (/api/patients/me)', async () => {
    api = fakeBackend({ 'GET /api/patients/me': anna });
    await syncPatients('patient');
    expect(getPatient(41).name).toBe('Anna Müller');
    expect(api.calls.map((c) => c.path)).toEqual(['/api/patients/me']);
  });
});
