import { localISO } from './dates';
import {
  login, logout, getCurrentUser, isPatient, homePathFor, listRoomAccounts,
} from './auth';
import { getToken } from './api';

const ORIGINAL_ENV = process.env.REACT_APP_API_URL;

// Start every test logged out, in demo mode
beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  delete process.env.REACT_APP_API_URL;
});

afterAll(() => {
  if (ORIGINAL_ENV === undefined) delete process.env.REACT_APP_API_URL;
  else process.env.REACT_APP_API_URL = ORIGINAL_ENV;
});

describe('demo mode (no backend)', () => {
  test('logs in the doctor with the right password', async () => {
    const result = await login('doctor', '1234', 'doctor');
    expect(result.ok).toBe(true);
    expect(getCurrentUser().role).toBe('doctor');
  });

  test('rejects a wrong password', async () => {
    expect((await login('doctor', 'wrong', 'doctor')).ok).toBe(false);
    expect(getCurrentUser()).toBeNull();
  });

  test('rejects a nurse account on the doctor tab', async () => {
    expect((await login('nurse', '1234', 'doctor')).ok).toBe(false);
  });

  test('the demo guest logs in with the room number and lands on the portal', async () => {
    const result = await login('sr-214', '1234', 'patient');
    expect(result.ok).toBe(true);
    expect(isPatient()).toBe(true);
    expect(getCurrentUser()).toEqual(expect.objectContaining({ roomId: 'SR-214', patientId: 1, name: 'Anna Müller' }));
    expect(homePathFor('patient')).toBe('/portal');
  });

  test('an empty room cannot log in and a room is refused on the staff tab', async () => {
    expect((await login('CB-108', '', 'patient')).message).toMatch(/not active/);
    expect((await login('SR-214', '1234', 'nurse')).ok).toBe(false);
  });

  test('logout clears the user', async () => {
    await login('nurse', '1234', 'nurse');
    logout();
    expect(getCurrentUser()).toBeNull();
  });

  test('the hotel account lands on the front desk', async () => {
    expect((await login('hotel', '1234', 'hotel')).ok).toBe(true);
    expect(homePathFor('hotel')).toBe('/hotel');
  });

  test('a room whose departure day has passed is checked out automatically', async () => {
    await listRoomAccounts(); // saves the demo rooms in this browser
    const rooms = JSON.parse(localStorage.getItem('resortClinicRoomAccounts'));
    rooms.find((r) => r.roomId === 'SR-214').checkOutDate = localISO(new Date(Date.now() - 86400000)); // ended yesterday
    localStorage.setItem('resortClinicRoomAccounts', JSON.stringify(rooms));

    expect((await login('SR-214', '1234', 'patient')).ok).toBe(false);
    expect((await listRoomAccounts()).find((r) => r.roomId === 'SR-214').patientId).toBeNull();
  });
});

// Check-in, check-out and employee accounts are made by the hotel: see hotel.test.js

describe('backend mode (REACT_APP_API_URL set, fetch mocked)', () => {
  beforeEach(() => {
    process.env.REACT_APP_API_URL = 'http://localhost:8080';
  });
  afterEach(() => {
    delete global.fetch;
  });

  test('calls POST /api/auth/login and keeps the token', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: () => Promise.resolve(JSON.stringify({
        token: 'abc.def.ghi',
        user: { id: 1, name: 'Dr. Mena', username: 'doctor', role: 'doctor' },
      })),
    });

    const result = await login('Doctor ', '1234', 'doctor');

    expect(result.ok).toBe(true);
    expect(global.fetch).toHaveBeenCalledWith('http://localhost:8080/api/auth/login', expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ username: 'doctor', password: '1234', role: 'doctor' }),
    }));
    expect(getToken()).toBe('abc.def.ghi');
    expect(getCurrentUser().name).toBe('Dr. Mena');
  });

  test('shows the backend error message', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 401,
      text: () => Promise.resolve(JSON.stringify({ message: 'Wrong username or password.' })),
    });
    const result = await login('doctor', 'nope', 'doctor');
    expect(result).toEqual({ ok: false, message: 'Wrong username or password.' });
  });

  test('explains when the server cannot be reached', async () => {
    global.fetch = jest.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    const result = await login('doctor', '1234', 'doctor');
    expect(result.ok).toBe(false);
    expect(result.message).toMatch(/cannot reach the server/i);
  });
});
