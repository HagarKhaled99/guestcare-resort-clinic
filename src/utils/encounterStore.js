// =============================================================
//  encounterStore – every saved encounter (owner: Menna).
//  Used by: Encounter page (save), Patients (visit history), Dashboard
//  (today's visits) and Statistics (monthly numbers).
//  With the backend on: syncEncounters() loads /api/encounters; submitEncounter() saves a visit with
//  its prescriptions (stock) and follow-up in ONE database transaction.
// =============================================================
import { visits as seedVisits } from '../data/mockData';
import { apiFetch, isBackendEnabled, notifyDataChanged, splitDateTime } from './api';
import { localISO } from './dates';

const KEY = 'resortClinicEncounters';

const byNewest = (a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`);

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (Array.isArray(saved)) return saved;
  } catch {
    // fall back to the demo data
  }
  return seedVisits.map((v) => ({ prescriptions: [], ...v }));
}

function save(list) {
  localStorage.setItem(KEY, JSON.stringify(list));
}

export function getEncounters() {
  return load().sort(byNewest);
}

export function getEncountersForPatient(patientId) {
  return getEncounters().filter((e) => String(e.patientId) === String(patientId));
}

export function getEncountersOnDate(date) {
  return getEncounters().filter((e) => e.date === date);
}

/** month = "2026-11" */
export function getEncountersInMonth(month) {
  return getEncounters().filter((e) => (e.date || '').startsWith(month));
}

/** Saves a new encounter and returns it with its id, date and time. */
export function addEncounter(encounter) {
  const list = load();
  const now = new Date();
  const created = {
    status: 'Completed',
    prescriptions: [],
    date: localISO(now),
    time: now.toTimeString().slice(0, 5),
    ...encounter,
    id: Math.max(0, ...list.map((e) => Number(e.id) || 0)) + 1,
  };
  save([created, ...list]);
  return created;
}

export function updateEncounter(id, changes) {
  const list = load();
  const index = list.findIndex((e) => String(e.id) === String(id));
  if (index < 0) return null;
  list[index] = { ...list[index], ...changes, id: list[index].id };
  save(list);
  return list[index];
}

// ---------- Database (only when the backend is on) ----------
const STATUS_FROM_API = { PROVISIONAL: 'Provisional', CONFIRMED: 'Confirmed' };
// vital sign names: page <-> API
const VITALS = [['systolic', 'systolic'], ['diastolic', 'diastolic'], ['pulse', 'pulse'], ['temperature', 'temperature'],
  ['respiratoryRate', 'respiratoryRate'], ['oxygenSaturation', 'spo2'], ['weight', 'weight']];
// "Investigations" and "Management" have no own column: they are kept in the notes, one line each
const NOTE_LINES = [['investigation', 'Investigations: '], ['disposition', 'Management: ']];

const numberOrNull = (v) => (v === '' || v === undefined || v === null ? null : Number(v));

export const encounterFromApi = (d) => {
  const vitals = Object.fromEntries(VITALS.filter(([, api]) => d.vitalSigns?.[api] != null).map(([page, api]) => [page, String(d.vitalSigns[api])]));
  const notes = String(d.notes || '').split('\n');
  const fromNotes = Object.fromEntries(NOTE_LINES.map(([key, prefix]) => [key, (notes.find((l) => l.startsWith(prefix)) || '').slice(prefix.length)]));
  return {
    id: d.id, patientId: d.patientId, ...splitDateTime(d.visitDateTime), status: 'Completed',
    complaint: d.complaint, history: d.history || '', examination: d.examination || '', vitals,
    classification: d.classification, diagnosis: d.diagnosis, diagnosisStatus: STATUS_FROM_API[d.diagnosisStatus] || d.diagnosisStatus,
    treatment: d.treatment || '', instructions: d.instructions || '', ...fromNotes,
    prescriptions: (d.prescriptions || []).map((p) => ({
      medicationId: p.medicationId, name: p.medicationName, quantity: p.quantity, dose: p.dose || '',
      frequency: p.frequency || '', durationDays: p.durationDays ?? '',
    })),
    followUpId: d.fromFollowUpId ?? null, plannedFollowUpId: d.plannedFollowUpId ?? null, warnings: d.warnings || [],
  };
};

/** The Encounter page's visit -> CreateRequest of POST /api/encounters. */
export const encounterToApi = (e, { followUp = null, fromFollowUpId = null } = {}) => ({
  patientId: Number(e.patientId), complaint: e.complaint, history: e.history || null, examination: e.examination || null,
  classification: e.classification, diagnosis: e.diagnosis,
  diagnosisStatus: String(e.diagnosisStatus || 'Provisional').toUpperCase(),
  treatment: e.treatment || null, instructions: e.instructions || null,
  notes: NOTE_LINES.filter(([key]) => e[key]).map(([key, prefix]) => prefix + e[key]).join('\n') || null,
  vitalSigns: VITALS.some(([page]) => e.vitals?.[page] !== undefined)
    ? Object.fromEntries(VITALS.map(([page, api]) => [api, numberOrNull(e.vitals?.[page])]))
    : null,
  prescriptions: (e.prescriptions || []).map((p) => ({
    medicationId: Number(p.medicationId), quantity: Number(p.quantity), dose: p.dose || null,
    frequency: p.frequency || null, durationDays: numberOrNull(p.durationDays),
  })),
  followUp, fromFollowUpId: fromFollowUpId ? Number(fromFollowUpId) : null,
});

/** Loads every saved visit from the database into this copy. */
const RECENT_DAYS = 30; // the schedule (week view), the patient lists and "last visit"; statistics ask the database

export async function syncEncounters() {
  if (!isBackendEnabled()) return false;
  const from = new Date();
  from.setDate(from.getDate() - RECENT_DAYS);
  save((await apiFetch(`/api/encounters?from=${localISO(from)}`)).map(encounterFromApi));
  notifyDataChanged();
  return true;
}

/**
 * Backend on: saves the visit, takes the prescriptions out of stock, plans the follow-up and completes
 * the follow-up it came from – all in one transaction (nothing is saved if the stock is not enough).
 * followUp = { date, time, reason } or null. Returns the saved visit; throws ApiError with the message.
 */
export async function submitEncounter(encounter, links = {}) {
  const saved = encounterFromApi(await apiFetch('/api/encounters', { method: 'POST', body: encounterToApi(encounter, links) }));
  save([saved, ...load().filter((e) => String(e.id) !== String(saved.id))]);
  notifyDataChanged();
  return saved;
}
