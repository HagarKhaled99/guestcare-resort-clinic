import { localISO, localISOInDays } from './dates';
import { getCurrentUser, listRoomAccounts, login } from './auth';
import { hotelCheckIn, hotelCheckOut, hotelChangeDeparture, hotelRegisterEmployee, hotelRooms } from './hotel';
import { getPatient, getPatients, savePatient } from './patientStore';
import { addFollowUp, getFollowUpsForPatient } from './followUpStore';

// Ivan Petrov is in the demo data (id 2) – the hotel sends his passport details, not the clinic's id
const ivan = { name: 'Ivan Petrov', dateOfBirth: '1974-07-02', gender: 'Male', nationality: 'Russian', phone: '+7 9123456677', language: 'ru' };
const lea = { name: 'Lea Wagner', dateOfBirth: '1990-04-12', gender: 'Female', nationality: 'Austrian', phone: '+43 6641234567' };
const stay = (roomId, guest, extra = {}) => ({
  roomId, guest, arrivalDate: localISO(), departureDate: localISOInDays(4), ...extra,
});

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  delete process.env.REACT_APP_API_URL;
});

test('a guest the clinic knows is linked (not copied) and logs in with the room and the chosen password', async () => {
  const before = getPatients().length;
  const result = await hotelCheckIn(stay('cb-108', { ...ivan, name: '  ivan   PETROV ' }, { password: 'sunny-sea' }));
  expect(result).toEqual(expect.objectContaining({
    ok: true, roomId: 'CB-108', hotel: 'Coral Bay Hotel', patientId: 2, newPatientRecord: false, temporaryPassword: null,
  }));
  expect(getPatients()).toHaveLength(before);
  expect(getPatient(2)).toEqual(expect.objectContaining({ placeOfStay: 'Coral Bay Hotel', room: '108', departureDate: localISOInDays(4) }));
  expect((await login('CB-108', 'sunny-sea', 'patient')).user.patientId).toBe(2);
});

test('a new guest gets a patient record and a temporary password; an unknown room gets its login', async () => {
  const result = await hotelCheckIn(stay('DR-305', lea));
  expect(result.newPatientRecord).toBe(true);
  expect(result.temporaryPassword).toMatch(/^\d{6}$/);
  expect(getPatient(result.patientId)).toEqual(expect.objectContaining({ name: 'Lea Wagner', patientType: 'Guest', placeOfStay: 'Desert Rose Hotel' }));
  expect((await login('dr-305', result.temporaryPassword, 'patient')).ok).toBe(true);
  expect((await listRoomAccounts()).find((r) => r.roomId === 'DR-305').occupied).toBe(true);
});

test('wrong rooms, dates and a busy room are refused', async () => {
  expect((await hotelCheckIn(stay('XX-101', lea))).message).toMatch(/Unknown hotel code/);
  expect((await hotelCheckIn(stay('214', lea))).message).toMatch(/SR-214/);
  expect((await hotelCheckIn(stay('SR-220', { ...lea, phone: '' }))).message).toMatch(/phone number is needed/);
  expect((await hotelCheckIn(stay('SR-220', lea, { arrivalDate: localISOInDays(1) }))).message).toMatch(/arrival day/);
  expect((await hotelCheckIn(stay('SR-220', lea, { departureDate: localISOInDays(-1) }))).message).toMatch(/past/);
  expect((await hotelCheckIn(stay('SR-214', ivan))).message).toMatch(/still occupied by Anna Müller/);
  await hotelCheckIn(stay('CB-108', ivan, { password: 'abcd' }));
  expect((await hotelCheckIn(stay('CB-119', ivan, { password: 'abcd' }))).message).toMatch(/already checked in to room CB-108/);
});

test('check-out ends the login at once, frees the room and logs the guest out', async () => {
  await hotelCheckIn(stay('CB-108', ivan, { password: 'abcd' }));
  await login('CB-108', 'abcd', 'patient');
  expect((await hotelCheckOut('CB-108')).ok).toBe(true);

  expect(getCurrentUser()).toBeNull();
  expect((await login('CB-108', 'abcd', 'patient')).ok).toBe(false);
  expect((await hotelRooms()).find((r) => r.roomId === 'CB-108')).toEqual(expect.objectContaining({ occupied: false, patientId: null }));
  expect(getPatient(2).departureDate).toBe(localISO()); // left early
});

test('an extended stay changes the departure of the login and of the patient record', async () => {
  await hotelCheckIn(stay('SR-220', lea, { password: 'abcd' }));
  const result = await hotelChangeDeparture('SR-220', localISOInDays(9));
  expect(result.ok).toBe(true);
  const room = (await hotelRooms()).find((r) => r.roomId === 'SR-220');
  expect(room.checkOutDate).toBe(localISOInDays(9));
  expect(getPatient(room.patientId).departureDate).toBe(localISOInDays(9));
});

test('a follow-up planned at the first visit shows in the room login once the hotel checks the guest in', async () => {
  const walkIn = savePatient({ ...lea, patientType: 'Guest' }); // the clinic registered and treated her first
  addFollowUp({ patientId: walkIn.id, date: localISOInDays(2), time: '19:00', reason: 'Check the skin', source: 'ENCOUNTER' });

  const result = await hotelCheckIn(stay('SR-220', lea, { password: 'lea-2026' }));
  expect(result.patientId).toBe(walkIn.id);
  const { user } = await login('SR-220', 'lea-2026', 'patient');
  expect(getFollowUpsForPatient(user.patientId)).toEqual([
    expect.objectContaining({ date: localISOInDays(2), time: '19:00', reason: 'Check the skin', status: 'Upcoming' }),
  ]);
});

test('the hotel registers an employee: phone number = username, temporary password works', async () => {
  const sara = { name: 'Sara Hassan', dateOfBirth: '1999-11-20', gender: 'Female', nationality: 'Egyptian', phone: '+20 1001234567' };
  const created = await hotelRegisterEmployee({ person: sara, room: '305' });
  expect(created).toEqual(expect.objectContaining({ ok: true, username: '+201001234567', patientId: 3, newPatientRecord: false }));
  expect((await login('+201001234567', created.temporaryPassword, 'patient')).user.patientId).toBe(3);

  expect((await hotelRegisterEmployee({ person: sara })).message).toMatch(/already has a portal account/);
  expect((await hotelRegisterEmployee({ person: { ...sara, phone: '' } })).message).toMatch(/phone number/);
});

describe('with the backend', () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
    delete process.env.REACT_APP_API_URL;
  });

  test('check-in sends the guest and the stay to POST /api/hotel/check-in', async () => {
    process.env.REACT_APP_API_URL = 'http://localhost:8080';
    global.fetch = jest.fn().mockResolvedValue({
      ok: true, status: 200,
      text: async () => JSON.stringify({ roomId: 'SR-220', hotel: 'Sunrise Resort', patientId: 9, guestName: 'Lea Wagner', newPatientRecord: true }),
    });
    const result = await hotelCheckIn(stay('sr-220', lea));
    expect(result).toEqual(expect.objectContaining({ ok: true, patientId: 9 }));
    const [url, options] = global.fetch.mock.calls[0];
    expect(url).toBe('http://localhost:8080/api/hotel/check-in');
    expect(JSON.parse(options.body)).toEqual({
      roomId: 'SR-220', arrivalDate: localISO(), departureDate: localISOInDays(4), password: null,
      guest: { fullName: 'Lea Wagner', dateOfBirth: '1990-04-12', sex: 'FEMALE', nationality: 'Austrian',
        phone: '+43 6641234567', address: null, language: null },
    });
  });
});
