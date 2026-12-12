// =============================================================
//  stayStore – the hotel stays of the guests (owner: Hagar). Same idea as the table guest_stays (Flyway V13):
//  one entry per stay, opened at check-in and CLOSED (never deleted) at check-out, so the clinic keeps
//  every stay; a guest who comes back is the same patient with one more stay.
//  Backend on: read from GET /api/stays (the hotel's check-in / check-out writes them).
//  Demo mode: kept in this browser; hotel.js and the automatic check-out in auth.js write them.
//  Entry: { id, patientId, guestName, room, hotel, arrivalDate, plannedDeparture, checkedInAt, checkedOutAt, checkOutType }
//  checkOutType: 'HOTEL' (on the departure day) | 'EARLY' (before it) | 'AUTOMATIC' (departure day passed)
// =============================================================
import { apiFetch, isBackendEnabled } from './api';
import { localISO, localISOInDays } from './dates';

const KEY = 'resortClinicStays';

// Demo: Anna Müller is in SR-214 now (as in V10) and was here last year too (as in the demo data V901)
const seedStays = () => [
  {
    id: 1, patientId: 1, guestName: 'Anna Müller', room: 'SR-118', hotel: 'Sunrise Resort',
    arrivalDate: localISOInDays(-380), plannedDeparture: localISOInDays(-366),
    checkedInAt: `${localISOInDays(-380)}T15:00:00`, checkedOutAt: `${localISOInDays(-368)}T10:00:00`, checkOutType: 'EARLY',
  },
  {
    id: 2, patientId: 1, guestName: 'Anna Müller', room: 'SR-214', hotel: 'Sunrise Resort',
    arrivalDate: localISOInDays(-4), plannedDeparture: localISOInDays(365),
    checkedInAt: `${localISOInDays(-4)}T14:00:00`, checkedOutAt: null, checkOutType: null,
  },
];

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (Array.isArray(saved)) return saved;
  } catch {
    // fall back to the demo stays
  }
  return seedStays();
}

const save = (stays) => localStorage.setItem(KEY, JSON.stringify(stays));
const nowLocal = () => `${localISO()}T${new Date().toTimeString().slice(0, 8)}`;
const openIn = (stays, room) => stays.find((s) => s.room === room && !s.checkedOutAt);

/** Demo mode: the guest leaves the room. automatic = the departure day passed without a check-out. */
export function closeStay(roomId, automatic = false) {
  const stays = load();
  const stay = openIn(stays, String(roomId).toUpperCase());
  if (!stay) return;
  stay.checkedOutAt = nowLocal();
  stay.checkOutType = automatic ? 'AUTOMATIC' : localISO() < stay.plannedDeparture ? 'EARLY' : 'HOTEL';
  save(stays);
}

/** Demo mode: check-in. A stay still open in the room (the guest before never checked out) is closed first. */
export function openStay({ patientId, guestName, roomId, hotel, arrivalDate, plannedDeparture }) {
  const room = String(roomId).toUpperCase();
  closeStay(room, true);
  const stays = load();
  stays.push({
    id: Math.max(0, ...stays.map((s) => Number(s.id) || 0)) + 1, patientId, guestName, room, hotel, arrivalDate, plannedDeparture,
    checkedInAt: nowLocal(), checkedOutAt: null, checkOutType: null,
  });
  save(stays);
}

/** Demo mode: the hotel extended or shortened the stay. */
export function changeStayDeparture(roomId, plannedDeparture) {
  const stays = load();
  const stay = openIn(stays, String(roomId).toUpperCase());
  if (!stay) return;
  stay.plannedDeparture = plannedDeparture;
  save(stays);
}

/** status: 'checked-out' (newest first) | 'current' | 'all'. Backend on: from the database. */
export async function listStays(status = 'all') {
  if (isBackendEnabled()) {
    try {
      return await apiFetch(`/api/stays?status=${status}`);
    } catch {
      return [];
    }
  }
  const stays = load();
  if (status === 'checked-out') {
    return stays.filter((s) => s.checkedOutAt).sort((a, b) => b.checkedOutAt.localeCompare(a.checkedOutAt));
  }
  if (status === 'current') return stays.filter((s) => !s.checkedOutAt).sort((a, b) => a.room.localeCompare(b.room));
  return [...stays].sort((a, b) => b.checkedInAt.localeCompare(a.checkedInAt));
}
