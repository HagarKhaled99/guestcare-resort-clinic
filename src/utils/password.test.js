import {
  login, logout, getCurrentUser, changePassword, requestPasswordReset, listPasswordResetRequests, resetPassword,
} from './auth';
import { getPatient } from './patientStore';
import { hotelCheckOut } from './hotel';

const ANNA = () => ({ phone: '+49 15122334455', checkInDate: getPatient(1).arrivalDate }); // room SR-214

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  delete process.env.REACT_APP_API_URL; // demo mode
});

test('a logged-in user changes their password', async () => {
  await login('nurse', '1234', 'nurse');
  expect((await changePassword('wrong', 'abcd')).ok).toBe(false);
  expect((await changePassword('1234', 'ab')).ok).toBe(false);
  expect((await changePassword('1234', 'sea-breeze')).ok).toBe(true);
  logout();
  expect((await login('nurse', '1234', 'nurse')).ok).toBe(false);
  expect((await login('nurse', 'sea-breeze', 'nurse')).ok).toBe(true);
});

test('an unknown username gets the same answer and creates no request', async () => {
  const answer = await requestPasswordReset('nobody');
  expect(answer.ok).toBe(true);
  await login('doctor', '1234', 'doctor');
  expect(await listPasswordResetRequests()).toEqual([]);
});

test('the doctor resets the nurse; the nurse must choose a new password', async () => {
  await requestPasswordReset('nurse');
  await requestPasswordReset('nurse'); // no duplicate

  await login('nurse', '1234', 'nurse');
  expect(await listPasswordResetRequests()).toEqual([]); // the nurse cannot reset staff
  logout();

  await login('doctor', '1234', 'doctor');
  const [request] = await listPasswordResetRequests();
  const result = await resetPassword(request.id);
  expect(result.temporaryPassword).toMatch(/^\d{6}$/);
  expect(await listPasswordResetRequests()).toEqual([]);
  logout();

  const signIn = await login('nurse', result.temporaryPassword, 'nurse');
  expect(signIn.user.mustChangePassword).toBe(true);
  await changePassword(result.temporaryPassword, 'my-own');
  expect(getCurrentUser().mustChangePassword).toBe(false);
});

test('the hotel reception resets a guest room password – the clinic and other hotels cannot', async () => {
  await requestPasswordReset('sr-214', ANNA());
  await login('doctor', '1234', 'doctor');
  expect(await listPasswordResetRequests()).toEqual([]);
  await login('nurse', '1234', 'nurse');
  expect(await listPasswordResetRequests()).toEqual([]);
  await login('coralbay', '1234', 'hotel');
  expect(await listPasswordResetRequests()).toEqual([]);
  await login('sunrise', '1234', 'hotel');
  const [request] = await listPasswordResetRequests();
  expect(request.username).toBe('SR-214');
  const result = await resetPassword(request.id);
  logout();
  expect((await login('SR-214', result.temporaryPassword, 'patient')).user.mustChangePassword).toBe(true);
});

test('a guest may type their name or the room without the dash', async () => {
  await requestPasswordReset('anna  müller', ANNA()); // Anna is checked in to SR-214
  await requestPasswordReset('sr214', ANNA()); // same account: no second request
  await login('sunrise', '1234', 'hotel');
  const list = await listPasswordResetRequests();
  expect(list.map((r) => r.username)).toEqual(['SR-214']);
});

test('a guest signs in with their name; on a staff tab they are told to use the Patient tab', async () => {
  expect((await login('Anna Müller', '1234', 'patient')).user.roomId).toBe('SR-214');
  logout();
  expect((await login('sr214', '1234', 'patient')).ok).toBe(true);
  logout();
  const wrongTab = await login('Anna Müller', '1234', 'doctor');
  expect(wrongTab.ok).toBe(false);
  expect(wrongTab.message).toMatch(/Patient tab and sign in with room SR-214/);
});

test('a guest must give the phone number given to the hotel and the check-in date; the answer is the same either way', async () => {
  const answers = [
    await requestPasswordReset('SR-214'), // nothing
    await requestPasswordReset('SR-214', { phone: '+49 1709999999', checkInDate: getPatient(1).arrivalDate }), // someone else's phone
    await requestPasswordReset('SR-214', { phone: '+49 15122334455', checkInDate: '2020-01-01' }), // wrong check-in day
  ];
  expect(new Set(answers.map((a) => a.message)).size).toBe(1);
  await login('sunrise', '1234', 'hotel');
  expect(await listPasswordResetRequests()).toEqual([]);
  logout();

  await requestPasswordReset('SR-214', ANNA());
  await login('sunrise', '1234', 'hotel');
  expect((await listPasswordResetRequests())[0]).toEqual(expect.objectContaining({ username: 'SR-214', identityChecked: true, phone: '+49 15122334455' }));
});

test('when the guest leaves before the hotel handles the request, it disappears', async () => {
  await requestPasswordReset('SR-214', ANNA());
  await hotelCheckOut('SR-214');
  await login('sunrise', '1234', 'hotel');
  expect(await listPasswordResetRequests()).toEqual([]);
});

test('the phone number may be written in any usual way', async () => {
  const { samePhone } = await import('./auth');
  expect(samePhone('+49 15122334455', '0049-151-2233-4455')).toBe(true);
  expect(samePhone('+49 15122334455', '0151 22334455')).toBe(true);
  expect(samePhone('+49 15122334455', '+49 15122334466')).toBe(false);
  expect(samePhone('', '')).toBe(false);
});
