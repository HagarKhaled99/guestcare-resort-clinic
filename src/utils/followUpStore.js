// =============================================================
//  followUpStore – the ONE shared list of follow-ups and appointments (owner: Ahmed).
//  TA comment 5: the Encounter page and the Follow-Ups page never keep separate
//  copies, so the date and time of a follow-up can never conflict.
//
//  Encounter  = a visit that has happened (medical record).
//  Follow-up  = a visit planned for the future, with a status:
//      Requested (patient booking) -> Upcoming (confirmed) -> Completed / Missed
//      Requested -> Declined
//      Missed -> Upcoming again (staff: "Undo missed" or "Reschedule")
//      Missed -> booked again by the patient (new Requested booking; the missed one keeps
//                "rebookedAs" = the new id and stays Missed for the statistics)
//  "Today" and "Overdue" are CALCULATED from the date, never stored.
//  No double booking: one doctor = one patient per date + time.
//  Backend on (REACT_APP_API_URL): every change is also sent to /api/follow-ups or
//  /api/appointments, and syncFollowUps() loads the list from the database. Pages stay the same.
// =============================================================
import { followUps as seedFollowUps, todayISO } from '../data/mockData';
import { apiFetch, isBackendEnabled } from './api';
import { localISO } from './dates';
import { clinicSlots } from './clinicSettings';
import { getEncountersOnDate } from './encounterStore';

const KEY = 'clinic-follow-ups';

// Clinic hours for patient bookings: the doctor's working hours (one or two periods), every 30 minutes
// (clinicSettings.js – the same rule as the backend). Emergencies can be reported at any time.
export { clinicSlots } from './clinicSettings';

// Statuses that keep the time slot busy
const BLOCKING = ['Requested', 'Upcoming', 'Completed'];

function normalise(f) {
  // old data used "Pending" or had no status
  const status = !f.status || f.status === 'Pending' ? 'Upcoming' : f.status;
  return { source: 'STAFF', ...f, status };
}

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (Array.isArray(saved)) return saved.map(normalise);
  } catch {
    // fall back to the demo data
  }
  return seedFollowUps.map(normalise);
}

function save(list) {
  localStorage.setItem(KEY, JSON.stringify(list));
  window.dispatchEvent(new Event('follow-ups-changed'));
}

// ---------- Database (only when the backend is on) ----------
const STATUS_FROM_API = { REQUESTED: 'Requested', UPCOMING: 'Upcoming', COMPLETED: 'Completed', MISSED: 'Missed', DECLINED: 'Declined' };
const fromApi = (d) => ({
  id: d.id, patientId: d.patientId, encounterId: d.encounterId, source: d.source, date: d.date, time: d.time,
  reason: d.reason, status: STATUS_FROM_API[d.status] || d.status, rebookedAs: d.rebookedAs ?? null,
});

/**
 * Loads the follow-ups from the database into the local copy (staff: all, patient: her/his own).
 * Returns true when it worked; without a backend nothing happens (false).
 */
export async function syncFollowUps(role) {
  if (!isBackendEnabled()) return false;
  try {
    const list = await apiFetch(role === 'patient' ? '/api/appointments/mine' : '/api/follow-ups');
    save(list.map(fromApi));
    return true;
  } catch (error) {
    window.dispatchEvent(new CustomEvent('follow-ups-sync-error', { detail: error.message }));
    return false;
  }
}

/** A change was saved here: send it to the database too, then reload the list from there (new ids). */
function mirror(path, method, body, role) {
  if (!isBackendEnabled()) return;
  apiFetch(path, { method, body })
    .then(() => syncFollowUps(role))
    .catch((error) => window.dispatchEvent(new CustomEvent('follow-ups-sync-error', { detail: error.message })));
}

const byDateTime = (a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`);

export function getFollowUps() {
  return load().sort(byDateTime);
}

export function getFollowUp(id) {
  return load().find((f) => String(f.id) === String(id)) || null;
}

export function getFollowUpsForPatient(patientId) {
  return getFollowUps().filter((f) => String(f.patientId) === String(patientId));
}

/** What the page shows: Overdue = date passed and still Upcoming. */
export function displayStatus(followUp, today = todayISO()) {
  if (followUp.status !== 'Upcoming') return followUp.status;
  if (followUp.date < today) return 'Overdue';
  if (followUp.date === today) return 'Today';
  return 'Upcoming';
}

export function isSlotTaken(date, time, ignoreId = null) {
  return load().some(
    (f) => f.date === date && f.time === time && BLOCKING.includes(f.status) && String(f.id) !== String(ignoreId)
  );
}

/** The clinic slots of a day that are not over yet (past times of today are not offered). */
export function bookableSlots(date, now = new Date()) {
  const nowTime = now.toTimeString().slice(0, 5);
  return clinicSlots().filter((t) => !(date === todayISO() && t <= nowTime));
}

const toMinutes = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/**
 * The one doctor's schedule = bookings AND visits: a walk-in visit (not started from a booking) keeps the doctor busy
 * in the 30-minute slot it started in. Same rule as FollowUpService.freeSlots in the backend.
 */
export function hasWalkInVisit(date, slot) {
  const start = toMinutes(slot);
  return getEncountersOnDate(date).some((e) => !e.followUpId && e.time
    && toMinutes(e.time) >= start && toMinutes(e.time) < start + 30);
}

/** Free clinic slots of a day, from the lists in this browser (staff: every booking; demo mode: everything). */
export function getFreeSlots(date, now = new Date()) {
  return bookableSlots(date, now).filter((t) => !isSlotTaken(date, t) && !hasWalkInVisit(date, t));
}

/**
 * Free slots for the PATIENT booking. Backend on: asked from the database (GET /api/appointments/free-slots) –
 * a patient's browser only holds her/his own bookings, so the times other patients took are only known there.
 * Without a backend: the shared demo list. Returns a Promise of the free times, or null when the server cannot be reached.
 */
export async function loadFreeSlots(date) {
  if (!isBackendEnabled()) return getFreeSlots(date);
  try {
    return await apiFetch(`/api/appointments/free-slots?date=${date}`);
  } catch {
    return null;
  }
}

const takenMessage = (date, time) => `The time ${date} ${time} is already booked. Please choose another time.`;

function insert(entry) {
  const list = load();
  const created = { ...entry, id: Math.max(0, ...list.map((f) => Number(f.id) || 0)) + 1 };
  save([...list, created]);
  return created;
}

/**
 * Staff or the Encounter page create a follow-up (status Upcoming).
 * source: 'STAFF' | 'ENCOUNTER'; encounterId: the encounter that planned it.
 * Returns { ok: true, followUp } or { ok: false, message }.
 */
/** Same text as FollowUpService: the one doctor only works in the clinic hours (clinic settings). */
export const OUTSIDE_HOURS = 'The doctor only sees patients in the clinic hours – choose one of the clinic time slots.';

export function addFollowUp({ patientId, date, time, reason, source = 'STAFF', encounterId = null }) {
  if (!patientId || !date || !time || !String(reason || '').trim()) {
    return { ok: false, message: 'Patient, date, time and reason are required.' };
  }
  if (!clinicSlots().includes(time)) return { ok: false, message: OUTSIDE_HOURS };
  if (isSlotTaken(date, time)) return { ok: false, message: takenMessage(date, time) };
  const followUp = insert({
    patientId: Number(patientId), date, time, reason: reason.trim(), status: 'Upcoming', source, encounterId,
  });
  if (source === 'STAFF') mirror('/api/follow-ups', 'POST', { patientId: Number(patientId), date, time, reason: reason.trim() });
  return { ok: true, followUp };
}

/** Patient portal booking: only clinic slots, not in the past, status Requested (TA comment 1). */
export function requestAppointment({ patientId, date, time, reason }) {
  const result = addRequest({ patientId, date, time, reason });
  if (result.ok) mirror('/api/appointments', 'POST', { date, time, reason: reason.trim() }, 'patient');
  return result;
}

function checkRequest({ date, time, reason }) {
  if (!date || date < todayISO()) return 'Please choose today or a later date.';
  if (!clinicSlots().includes(time)) return 'Please choose one of the free time slots.';
  if (!String(reason || '').trim()) return 'Please write the reason for the visit.';
  return '';
}

/**
 * Patient booking that WAITS for the database (backend on): the server decides whether the time is still free
 * (another patient may have taken it a second ago) – the patient sees "sent" only when it was really saved.
 * Without a backend it is requestAppointment(). Returns a Promise of { ok, followUp | message }.
 */
export async function sendAppointmentRequest({ patientId, date, time, reason }) {
  if (!isBackendEnabled()) return requestAppointment({ patientId, date, time, reason });
  const problem = checkRequest({ date, time, reason });
  if (problem) return { ok: false, message: problem };
  return saveOnServer('/api/appointments', { date, time, reason: reason.trim() });
}

/** Patient: book a missed appointment again, waiting for the database (backend on). */
export async function sendRebook(id, { date, time }) {
  if (!isBackendEnabled()) return rebookMissed(id, { date, time });
  return saveOnServer(`/api/appointments/${id}/rebook`, { date, time });
}

async function saveOnServer(path, body) {
  try {
    const saved = fromApi(await apiFetch(path, { method: 'POST', body }));
    await syncFollowUps('patient');
    return { ok: true, followUp: saved };
  } catch (error) {
    return { ok: false, message: error.message };
  }
}

function addRequest({ patientId, date, time, reason }) {
  const problem = checkRequest({ date, time, reason });
  if (problem) return { ok: false, message: problem };
  if (isSlotTaken(date, time) || hasWalkInVisit(date, time)) return { ok: false, message: takenMessage(date, time) };
  const followUp = insert({
    patientId: Number(patientId), date, time, reason: reason.trim(), status: 'Requested', source: 'PATIENT_BOOKING', encounterId: null,
  });
  return { ok: true, followUp };
}

function change(id, allowedFrom, changes) {
  const list = load();
  const index = list.findIndex((f) => String(f.id) === String(id));
  if (index < 0) return { ok: false, message: 'Follow-up not found.' };
  if (allowedFrom && !allowedFrom.includes(list[index].status)) {
    return { ok: false, message: `This follow-up is already ${list[index].status}.` };
  }
  list[index] = { ...list[index], ...changes };
  save(list);
  return { ok: true, followUp: list[index] };
}

/** Staff actions; each one is also saved in the database when the backend is on. */
function staffChange(id, allowedFrom, changes, apiAction, body) {
  const result = change(id, allowedFrom, changes);
  if (result.ok) mirror(`/api/follow-ups/${id}/${apiAction}`, 'PATCH', body);
  return result;
}

export const confirmRequest = (id) => staffChange(id, ['Requested'], { status: 'Upcoming' }, 'confirm');
export const declineRequest = (id) => staffChange(id, ['Requested'], { status: 'Declined' }, 'decline');
export const markMissed = (id) => staffChange(id, ['Upcoming'], { status: 'Missed' }, 'missed');

const alreadyRebooked = { ok: false, message: 'The patient already booked this missed appointment again.' };

/** Staff: "missed" was chosen by mistake – the appointment is upcoming again. */
export function undoMissed(id) {
  if (getFollowUp(id)?.rebookedAs) return alreadyRebooked;
  return staffChange(id, ['Missed'], { status: 'Upcoming' }, 'undo-missed');
}

/** Staff: move an appointment. A missed one gets the new time and is upcoming again. */
const nowHHMM = (d = new Date()) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

export function reschedule(id, date, time) {
  if (!date || !time) return { ok: false, message: 'Choose the new date and time.' };
  if (`${date} ${time}` < `${todayISO()} ${nowHHMM()}`) return { ok: false, message: 'The new date and time cannot be in the past.' };
  if (!clinicSlots().includes(time)) return { ok: false, message: OUTSIDE_HOURS };
  if (isSlotTaken(date, time, id)) return { ok: false, message: takenMessage(date, time) };
  const current = getFollowUp(id);
  if (current?.status === 'Missed') {
    if (current.rebookedAs) return alreadyRebooked;
    return staffChange(id, ['Missed'], { date, time, status: 'Upcoming' }, 'reschedule', { date, time });
  }
  return staffChange(id, ['Upcoming', 'Requested'], { date, time }, 'reschedule', { date, time });
}

/** Missed appointments of a patient that she/he can still book again (not older than 30 days). */
export function getMissedToRebook(patientId, today = todayISO()) {
  const from = new Date(`${today}T12:00:00`);
  from.setDate(from.getDate() - 30);
  const since = localISO(from);
  return getFollowUpsForPatient(patientId)
    .filter((f) => f.status === 'Missed' && !f.rebookedAs && f.date >= since)
    .reverse();
}

/**
 * Patient portal: book a missed appointment again – same reason, a new free time.
 * The new booking is a request the nurse confirms; the missed one stays Missed and remembers it.
 */
export function rebookMissed(id, { date, time }) {
  const missed = getFollowUp(id);
  if (!missed || missed.status !== 'Missed') return { ok: false, message: 'Only a missed appointment can be booked again.' };
  if (missed.rebookedAs) return alreadyRebooked;
  const result = addRequest({ patientId: missed.patientId, date, time, reason: missed.reason });
  if (!result.ok) return result;
  change(id, ['Missed'], { rebookedAs: result.followUp.id });
  mirror(`/api/appointments/${id}/rebook`, 'POST', { date, time }, 'patient');
  return result;
}

/** "Start visit": called by the Encounter page when the linked encounter is saved. */
export function completeFollowUp(id, visitEncounterId) {
  return change(id, ['Upcoming', 'Requested'], { status: 'Completed', visitEncounterId });
}
