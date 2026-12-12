// =============================================================
//  Clinic settings (owner: Hagar, clinical feedback Dec 2026):
//   - working hours in one or two periods (e.g. 2 h in the morning + 2 h in the evening) – patients book inside them
//   - the doctor's phone for the "Call the doctor" button of the emergency page
//  Backend: GET /api/clinic/settings (no login needed), PUT by the doctor (Flyway V15). Demo mode: this browser.
// =============================================================
import { apiFetch, isBackendEnabled, notifyDataChanged } from './api';
import { formatTime12 } from './dates';

const KEY = 'clinicSettings';
export const SLOT_MINUTES = 30;
export const CLINIC_SETTINGS_CHANGED = 'clinic-settings-changed';

export const DEFAULT_SETTINGS = {
  doctorName: 'Dr. Mena', doctorPhone: '+20 1000000001',
  morningStart: '09:00', morningEnd: '11:00', eveningStart: '18:00', eveningEnd: '20:00',
};

const hhmm = (t) => (t ? String(t).slice(0, 5) : '');
const minutes = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const clean = (s) => ({
  doctorName: s.doctorName || DEFAULT_SETTINGS.doctorName, doctorPhone: s.doctorPhone || DEFAULT_SETTINGS.doctorPhone,
  morningStart: hhmm(s.morningStart), morningEnd: hhmm(s.morningEnd), eveningStart: hhmm(s.eveningStart), eveningEnd: hhmm(s.eveningEnd),
});

/** The settings known in this browser (from the backend after loadClinicSettings, else the defaults). */
export function getClinicSettings() {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY));
    return stored ? clean(stored) : { ...DEFAULT_SETTINGS };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function store(settings) {
  localStorage.setItem(KEY, JSON.stringify(clean(settings)));
  window.dispatchEvent(new Event(CLINIC_SETTINGS_CHANGED));
}

/** The bookable times: every 30 minutes inside the periods, e.g. ["09:00", "09:30", "10:00", "10:30", "18:00", …]. */
export function clinicSlots(settings = getClinicSettings()) {
  const slots = [];
  [[settings.morningStart, settings.morningEnd], [settings.eveningStart, settings.eveningEnd]].forEach(([from, to]) => {
    if (!from || !to) return;
    for (let m = minutes(from); m + SLOT_MINUTES <= minutes(to); m += SLOT_MINUTES) {
      slots.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
    }
  });
  return slots;
}

/** "9:00 AM – 11:00 AM · 6:00 PM – 8:00 PM" */
export function hoursText(settings = getClinicSettings()) {
  return [[settings.morningStart, settings.morningEnd], [settings.eveningStart, settings.eveningEnd]]
    .filter(([a, b]) => a && b).map(([a, b]) => `${formatTime12(a)} – ${formatTime12(b)}`).join(' · ');
}

/** Same rules as ClinicSettingsService.check. Returns an error text or null. */
export function checkSettings(s) {
  if (!String(s.doctorName || '').trim()) return "Enter the doctor's name.";
  if (!/^\+\d{1,4} ?\d{6,12}$/.test(String(s.doctorPhone || '').trim())) return "The doctor's phone must look like +20 1001234567.";
  if (!s.morningStart || !s.morningEnd || s.morningStart >= s.morningEnd) return 'The first period must start before it ends.';
  const evening = s.eveningStart || s.eveningEnd;
  if (evening && (!s.eveningStart || !s.eveningEnd || s.eveningStart >= s.eveningEnd)) {
    return 'The second period must start before it ends (or leave both empty).';
  }
  if (evening && s.eveningStart < s.morningEnd) return 'The second period must start after the first one ends.';
  if ([s.morningStart, s.morningEnd, s.eveningStart, s.eveningEnd].some((t) => t && minutes(t) % SLOT_MINUTES !== 0)) {
    return 'Use full or half hours (e.g. 09:00, 18:30).';
  }
  return null;
}

/** Backend on: fetch the settings once (also on the login page – no token needed). */
export async function loadClinicSettings() {
  if (!isBackendEnabled()) return getClinicSettings();
  try {
    store(await apiFetch('/api/clinic/settings', { auth: false }));
  } catch {
    // offline: keep the last known settings
  }
  return getClinicSettings();
}

/** The doctor saves new hours / phone. Returns { ok, settings } or { ok: false, message }. */
export async function saveClinicSettings(input) {
  const settings = clean(input);
  const problem = checkSettings(settings);
  if (problem) return { ok: false, message: problem };
  const body = { ...settings, eveningStart: settings.eveningStart || null, eveningEnd: settings.eveningEnd || null };
  if (isBackendEnabled()) {
    try {
      store(await apiFetch('/api/clinic/settings', { method: 'PUT', body }));
    } catch (error) {
      return { ok: false, message: error.message };
    }
  } else {
    store(settings);
  }
  notifyDataChanged();
  return { ok: true, settings: getClinicSettings() };
}
