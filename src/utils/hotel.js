// =============================================================
//  Hotel connection (owner: Hagar). The HOTEL – not the clinic – opens and closes the guests'
//  room logins: when the reception checks a guest in, the hotel's system sends the guest and the room,
//  and the clinic links them automatically. Doctors and nurses cannot check anyone in or out.
//
//  Check-in looks for the guest among the clinic's patients first (same name + date of birth –
//  e.g. a walk-in the clinic treated before the hotel registered them). Found → that record is linked,
//  so a follow-up planned at the first visit appears in the guest's room login. Not found → a new record.
//
//  - With REACT_APP_API_URL set: /api/hotel/... (only the "hotel" account may call it).
//  - Demo mode: the same rules, kept in this browser.
//  All functions return a Promise of { ok: true, ... } or { ok: false, message }.
// =============================================================
import { apiFetch, isBackendEnabled, notifyDataChanged } from './api';
import { localISO } from './dates';
import {
  emptyRoom, getCurrentUser, getLocalPatientAccounts, loadRooms, normalRoom, publicRoom, saveLocalPatientAccounts, saveRooms,
  setMustChange, DEMO_USERS,
} from './auth';
import { getPatient, getPatients, savePatient } from './patientStore';
import { changeStayDeparture, closeStay, openStay } from './stayStore';

/** Hotel code (first letters of the room ID) → hotel name. Same names as the patient form. */
export const HOTELS = { SR: 'Sunrise Resort', CB: 'Coral Bay Hotel', DR: 'Desert Rose Hotel' };
export const STAFF_HOUSING = 'Staff housing';

export const hotelOf = (roomId) => HOTELS[String(roomId).split('-')[0].toUpperCase()] || '';

const ROOM_PATTERN = /^[A-Z]{2}-\d{2,4}$/;
const temporaryPassword = () => String(Math.floor(Math.random() * 1000000)).padStart(6, '0');
const sameName = (a, b) => String(a).trim().replace(/\s+/g, ' ').toLowerCase() === String(b).trim().replace(/\s+/g, ' ').toLowerCase();
const fail = (message) => ({ ok: false, message });

/** The hotel of the signed-in reception ("SR", "CB", "DR"); null = the central system, all hotels. */
export const myHotelCode = () => getCurrentUser()?.hotelCode || null;
/** A reception only works on its own hotel's rooms (same rule as HotelService.requireOwnHotel). */
const otherHotel = (roomId) => {
  const code = myHotelCode();
  return code && !normalRoom(roomId).startsWith(`${code}-`) ? `Room ${normalRoom(roomId)} belongs to another hotel.` : null;
};

async function call(request) {
  try {
    const result = await request();
    notifyDataChanged();
    return { ok: true, ...result };
  } catch (error) {
    return fail(error.message);
  }
}

/** The person as the page has it → HotelDtos.Person of the API. */
const personToApi = (p) => ({
  fullName: p.name, dateOfBirth: p.dateOfBirth, sex: String(p.gender || '').toUpperCase(), nationality: p.nationality,
  phone: p.phone || null, address: p.address || null, language: p.language || null,
});

function checkPerson(p, phoneRequired = false) {
  if (!p.name?.trim() || !p.dateOfBirth || !p.gender || !p.nationality?.trim()) {
    return 'Enter the full name, date of birth, sex and nationality.';
  }
  if (p.dateOfBirth > localISO()) return 'The date of birth cannot be in the future.';
  if (p.phone && !/^\+\d{1,4} \d{6,12}$/.test(p.phone)) return 'The phone number must look like +20 1001234567.';
  if (phoneRequired && !p.phone) return 'The employee needs a phone number (it is the username).';
  return null;
}

/** A patient the clinic already knows: same type, same date of birth, same name. */
const findKnown = (person, type) => getPatients().find((p) => p.patientType === type
  && p.dateOfBirth === person.dateOfBirth && sameName(p.name, person.name));

/** Every room of the three hotels: { roomId, occupied, patientId, guestName, checkOutDate }. */
export async function hotelRooms() {
  if (isBackendEnabled()) {
    try {
      return await apiFetch('/api/hotel/rooms');
    } catch {
      return [];
    }
  }
  const code = myHotelCode();
  return loadRooms().filter((room) => !code || room.roomId.startsWith(`${code}-`))
    .map((room) => ({ ...publicRoom(room), checkInDate: getPatient(room.patientId)?.arrivalDate || null }));
}

/**
 * The reception checks a guest in. guest = { name, dateOfBirth, gender, nationality, phone, address, language }.
 * Returns { ok, roomId, hotel, patientId, guestName, newPatientRecord, checkOutDate, temporaryPassword? }.
 */
export async function hotelCheckIn({ roomId, guest, arrivalDate, departureDate, password = '' }) {
  const id = normalRoom(roomId);
  const today = localISO();
  const problem = checkPerson(guest);
  if (problem) return fail(problem);
  if (!String(guest.phone || '').trim()) {
    return fail("The guest's phone number is needed: the clinic calls it back, and the guest uses it to get a new room password.");
  }
  if (!ROOM_PATTERN.test(id)) return fail('Room must look like SR-214.');
  if (otherHotel(id)) return fail(otherHotel(id));
  if (!hotelOf(id)) return fail(`Unknown hotel code in ${id} – use ${Object.keys(HOTELS).join(', ')}.`);
  if (!arrivalDate || !departureDate) return fail('Enter the arrival and the departure date.');
  if (arrivalDate > today) return fail('The guest is checked in on the arrival day, not before.');
  if (departureDate < today) return fail('The departure date is in the past.');
  if (departureDate < arrivalDate) return fail('The departure date cannot be before the arrival date.');
  if (password && password.length < 4) return fail('The password needs at least 4 characters.');

  if (isBackendEnabled()) {
    return call(() => apiFetch('/api/hotel/check-in', {
      method: 'POST',
      body: { roomId: id, guest: personToApi(guest), arrivalDate, departureDate, password: password || null },
    }));
  }

  const rooms = loadRooms();
  let room = rooms.find((r) => r.roomId === id);
  if (!room) { // the hotel knows its rooms: a room the clinic had not seen gets its account now
    room = emptyRoom({ roomId: id });
    rooms.push(room);
  }
  if (room.active) return fail(`Room ${id} is still occupied by ${room.guestName} – check that guest out first.`);
  const known = findKnown(guest, 'Guest');
  const elsewhere = known && rooms.find((r) => r.active && String(r.patientId) === String(known.id));
  if (elsewhere) return fail(`${known.name} is already checked in to room ${elsewhere.roomId}.`);

  const hotel = hotelOf(id);
  const saved = savePatient({
    ...(known || { allergies: '', chronicDiseases: '', currentMedicines: '' }),
    name: known ? known.name : guest.name.trim(), dateOfBirth: guest.dateOfBirth, gender: guest.gender,
    nationality: guest.nationality.trim(), phone: guest.phone || known?.phone || '', address: guest.address || known?.address || '',
    language: guest.language || known?.language || '', patientType: 'Guest', placeOfStay: hotel, room: id.split('-')[1],
    arrivalDate, departureDate,
  });
  const generated = password ? null : temporaryPassword();
  setMustChange(id, false);
  // Demo mode only: kept in this browser. With the backend the password is stored as a BCrypt hash.
  Object.assign(room, { patientId: saved.id, guestName: saved.name, password: password || generated, checkOutDate: departureDate, active: true });
  saveRooms(rooms);
  openStay({ patientId: saved.id, guestName: saved.name, roomId: id, hotel, arrivalDate, plannedDeparture: departureDate });
  notifyDataChanged();
  return {
    ok: true, roomId: id, hotel, patientId: saved.id, guestName: saved.name, newPatientRecord: !known,
    checkOutDate: departureDate, temporaryPassword: generated,
  };
}

/** The guest leaves: the room login stops at once and the room is free. */
export async function hotelCheckOut(roomId) {
  const id = normalRoom(roomId);
  if (otherHotel(id)) return fail(otherHotel(id));
  if (isBackendEnabled()) return call(() => apiFetch(`/api/hotel/rooms/${encodeURIComponent(id)}/check-out`, { method: 'POST' }));

  const rooms = loadRooms();
  const index = rooms.findIndex((r) => r.roomId === id);
  if (index < 0) return fail(`Unknown room ${id}.`);
  const guest = getPatients().find((p) => String(p.id) === String(rooms[index].patientId));
  const today = localISO();
  if (guest && (!guest.departureDate || guest.departureDate > today)) savePatient({ ...guest, departureDate: today }); // left early
  closeStay(id); // the stay is kept as a checked-out guest, nothing is deleted
  rooms[index] = emptyRoom(rooms[index]);
  saveRooms(rooms);
  notifyDataChanged();
  return { ok: true, roomId: id };
}

/** The stay is extended or shortened: the room login works until the end of the new day. */
export async function hotelChangeDeparture(roomId, departureDate) {
  const id = normalRoom(roomId);
  if (!departureDate) return fail('Enter the new departure date.');
  if (otherHotel(id)) return fail(otherHotel(id));
  if (departureDate < localISO()) return fail('The departure date is in the past.');
  if (isBackendEnabled()) {
    return call(() => apiFetch(`/api/hotel/rooms/${encodeURIComponent(id)}/departure`, { method: 'POST', body: { departureDate } }));
  }
  const rooms = loadRooms();
  const room = rooms.find((r) => r.roomId === id && r.active);
  if (!room) return fail(`Room ${id} is empty.`);
  room.checkOutDate = departureDate;
  saveRooms(rooms);
  changeStayDeparture(room.roomId, departureDate);
  const guest = getPatients().find((p) => String(p.id) === String(room.patientId));
  if (guest) savePatient({ ...guest, departureDate });
  notifyDataChanged();
  return { ok: true, roomId: id, checkOutDate: departureDate };
}

/**
 * A new temporary room password (new guest, or the guest forgot it at the desk) – shown once; the guest chooses an
 * own one at the next sign-in. Returns { ok, roomId, guestName, temporaryPassword }.
 */
export async function hotelNewRoomPassword(roomId) {
  const id = normalRoom(roomId);
  if (otherHotel(id)) return fail(otherHotel(id));
  if (isBackendEnabled()) return call(() => apiFetch(`/api/hotel/rooms/${encodeURIComponent(id)}/password`, { method: 'POST' }));
  const rooms = loadRooms();
  const room = rooms.find((r) => r.roomId === id && r.active && r.patientId);
  if (!room) return fail(`Room ${id} is empty.`);
  room.password = temporaryPassword();
  saveRooms(rooms);
  setMustChange(id, true);
  return { ok: true, roomId: id, guestName: room.guestName, temporaryPassword: room.password };
}

/**
 * A resort employee gets a portal account: username = phone number without spaces, temporary 6-digit password.
 * Returns { ok, patientId, name, newPatientRecord, username, temporaryPassword }.
 */
export async function hotelRegisterEmployee({ person, housing = STAFF_HOUSING, room = '' }) {
  const problem = checkPerson(person, true);
  if (problem) return fail(problem);
  if (isBackendEnabled()) {
    return call(() => apiFetch('/api/hotel/employees', {
      method: 'POST', body: { person: personToApi(person), housing: housing || null, room: room || null },
    }));
  }

  const username = person.phone.replace(/\s+/g, '');
  const accounts = getLocalPatientAccounts();
  const known = findKnown(person, 'Staff');
  if (known && accounts.some((a) => String(a.patientId) === String(known.id))) {
    return fail(`${known.name} already has a portal account.`);
  }
  if ([...DEMO_USERS, ...accounts].some((a) => a.username === username)) {
    return fail(`An account with the phone number ${person.phone} already exists.`);
  }
  const saved = savePatient({
    ...(known || { allergies: '', chronicDiseases: '', currentMedicines: '' }),
    name: known ? known.name : person.name.trim(), dateOfBirth: person.dateOfBirth, gender: person.gender,
    nationality: person.nationality.trim(), phone: person.phone, address: person.address || known?.address || '',
    language: person.language || known?.language || '', patientType: 'Staff', placeOfStay: housing || STAFF_HOUSING, room,
    arrivalDate: '', departureDate: '',
  });
  const password = temporaryPassword();
  // Demo mode only: kept in this browser. With the backend the password is stored as a BCrypt hash.
  saveLocalPatientAccounts([...accounts, { username, password, name: saved.name, role: 'patient', patientId: saved.id }]);
  notifyDataChanged();
  return { ok: true, patientId: saved.id, name: saved.name, newPatientRecord: !known, username, temporaryPassword: password };
}
