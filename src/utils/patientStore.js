// =============================================================
//  patientStore – the ONE list of patients used by every page (owner: Menna).
//  Patients, Encounter, Follow-Ups, Intake form, Dashboard, Statistics and the
//  Patient portal all read from here, so a new or edited patient shows everywhere.
//  With the backend on (REACT_APP_API_URL): syncPatients() loads the list from /api/patients
//  into this copy, and persistPatient() saves through the API (the database gives the id).
// =============================================================
import { patients as seedPatients } from '../data/mockData';
import { apiFetch, isBackendEnabled, notifyDataChanged } from './api';

const KEY = 'resortClinicPatients';

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (Array.isArray(saved)) return saved;
  } catch {
    // fall back to the demo data
  }
  return seedPatients.map((p) => ({ ...p }));
}

function save(list) {
  localStorage.setItem(KEY, JSON.stringify(list));
}

export function getPatients() {
  return load();
}

export function getPatient(id) {
  return load().find((p) => String(p.id) === String(id)) || null;
}

/** Search by name, room or nationality (same rule as GET /api/patients?q=). */
export function searchPatients(query) {
  const q = String(query || '').trim().toLowerCase();
  const list = load();
  if (!q) return list;
  return list.filter(
    (p) =>
      (p.name || '').toLowerCase().includes(q) ||
      String(p.room || '').toLowerCase().includes(q) ||
      (p.nationality || '').toLowerCase().includes(q)
  );
}

/** Insert (no id or unknown id) or update (known id). Returns the saved patient. */
export function savePatient(patient) {
  const list = load();
  const index = list.findIndex((p) => String(p.id) === String(patient.id));
  // "age" is never stored – it is always calculated from dateOfBirth
  const { age: _notStored, ...clean } = patient;

  if (index >= 0) {
    list[index] = { ...list[index], ...clean };
    save(list);
    return list[index];
  }
  const nextId = Math.max(0, ...list.map((p) => Number(p.id) || 0)) + 1;
  const created = { ...clean, id: nextId };
  save([created, ...list]);
  return created;
}

// ---------- Database (only when the backend is on) ----------
const title = (word) => (word ? word.charAt(0) + word.slice(1).toLowerCase() : '');
// Patient type: GUEST (hotel), STAFF (resort employee), NON_GUEST (staying nearby, no hotel room) – Flyway V16
const TYPE_FROM_API = { GUEST: 'Guest', STAFF: 'Staff', NON_GUEST: 'Non-guest' };
const typeToApi = (type) => String(type || 'Guest').toUpperCase().replace('-', '_');

/** PatientDto from the API -> the shape the pages use. */
export const patientFromApi = (d) => ({
  id: d.id, name: d.fullName, dateOfBirth: d.dateOfBirth, gender: title(d.sex), nationality: d.nationality,
  phone: d.phone || '', address: d.address || '', patientType: TYPE_FROM_API[d.patientType] || title(d.patientType), placeOfStay: d.placeOfStay || '',
  room: d.room || '', allergies: d.allergies || '', chronicDiseases: d.chronicDiseases || '',
  currentMedicines: d.currentMedicines || '', language: d.language || '', arrivalDate: d.arrivalDate || '',
  departureDate: d.departureDate || '',
});

const empty = (v) => (v === undefined || v === null || String(v).trim() === '' ? null : v);

/** The page's patient -> PatientRequest of POST / PUT /api/patients. */
export const patientToApi = (p) => ({
  fullName: p.name, dateOfBirth: p.dateOfBirth, sex: String(p.gender || '').toUpperCase(),
  nationality: p.nationality, phone: empty(p.phone), address: empty(p.address),
  patientType: typeToApi(p.patientType), placeOfStay: empty(p.placeOfStay), room: empty(p.room),
  allergies: empty(p.allergies), chronicDiseases: empty(p.chronicDiseases), currentMedicines: empty(p.currentMedicines),
  language: empty(p.language), arrivalDate: empty(p.arrivalDate), departureDate: empty(p.departureDate),
});

function upsert(patient) {
  const list = load();
  const index = list.findIndex((p) => String(p.id) === String(patient.id));
  if (index >= 0) list[index] = patient;
  else list.unshift(patient);
  save(list);
  return patient;
}

/** Loads the patients from the database (staff: all, patient: only her/his own record). */
export async function syncPatients(role) {
  if (!isBackendEnabled()) return false;
  if (role === 'patient') {
    upsert(patientFromApi(await apiFetch('/api/patients/me')));
  } else {
    save((await apiFetch('/api/patients')).map(patientFromApi));
  }
  notifyDataChanged();
  return true;
}

/**
 * New or edited patient, saved in the database when the backend is on (the database gives the id),
 * otherwise in this browser. Returns the saved patient; throws ApiError with the backend's message.
 */
export async function persistPatient(patient) {
  if (!isBackendEnabled()) return savePatient(patient);
  const known = patient.id && getPatient(patient.id);
  const saved = await apiFetch(known ? `/api/patients/${patient.id}` : '/api/patients', {
    method: known ? 'PUT' : 'POST',
    body: patientToApi(known ? { ...known, ...patient } : patient),
  });
  const result = upsert(patientFromApi(saved));
  notifyDataChanged();
  return result;
}

/** Change a few fields, e.g. after the intake form: updatePatient(3, { allergies: 'Penicillin' }). */
export function updatePatient(id, changes) {
  const current = getPatient(id);
  if (!current) return null;
  return savePatient({ ...current, ...changes, id: current.id });
}
