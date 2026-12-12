import {
  addEmergencyAlert, advanceEmergencyStatus, getActiveEmergencies, getEmergencyAlerts,
  getReportsOfPatient, declineEmergency,
  syncEmergencies, reportEmergency, declineReport, advanceReport,
} from './emergencyStorage';
import fakeBackend from './fakeBackend';

const PHOTO = 'data:image/png;base64,iVBORw0KGgo='; // a photo of the incident (optional)

beforeEach(() => localStorage.clear());

test('type and location are mandatory', () => {
  expect(addEmergencyAlert({ type: '', location: 'Pool' }).ok).toBe(false);
  expect(addEmergencyAlert({ type: 'Fall / injury', location: ' ' }).ok).toBe(false);
});

const patientReport = () => addEmergencyAlert({
  type: 'Allergic reaction', location: 'Sunrise Resort, room 214', reportedBy: 'Anna Müller',
  reporterRole: 'patient', reporterPatientId: 1, photo: PHOTO,
}).alert;

test('a patient report goes straight to the doctor – the nurse does not triage', () => {
  const alert = patientReport();
  expect(alert.reportedByPatient).toBe(true);
  expect(alert.status).toBe('Sent');
  expect(getActiveEmergencies().some((a) => a.id === alert.id)).toBe(true);
});

test('a nurse report goes straight to the doctor', () => {
  const { alert } = addEmergencyAlert({ type: 'Heat stroke', location: 'Tennis court', reportedBy: 'Nurse Mona Ali', reporterRole: 'nurse' });
  expect(alert.status).toBe('Sent');
  expect(getActiveEmergencies().some((a) => a.id === alert.id)).toBe(true);
});

test('an old report that still waited for the nurse is shown to the doctor', () => {
  localStorage.setItem('resortClinicEmergencyAlerts', JSON.stringify([{ id: 1, type: 'Fall / injury', location: 'Pool', status: 'Waiting for nurse' }]));
  expect(getActiveEmergencies().map((a) => a.status)).toEqual(['Sent']);
});

test('the doctor answers "not an emergency" with advice: the patient sees it', () => {
  const alert = patientReport();
  expect(declineEmergency(alert.id, { advice: ' ', doctor: {} }).ok).toBe(false); // advice is required
  declineEmergency(alert.id, { advice: 'Drink water and rest in the shade.', doctor: { name: 'Dr. Mena' } });

  const mine = getReportsOfPatient(1)[0];
  expect(mine).toEqual(expect.objectContaining({ status: 'Declined', nurseAdvice: 'Drink water and rest in the shade.', reviewedBy: 'Dr. Mena' }));
  expect(mine.history.map((h) => h.status)).toEqual(['Sent', 'Not an emergency – answered by the doctor']);
  expect(getActiveEmergencies().some((a) => a.id === alert.id)).toBe(false);
  expect(advanceEmergencyStatus(alert.id, { name: 'Dr. Mena' }).status).toBe('Declined'); // answered: it stays so
  expect(declineEmergency(alert.id, { advice: 'Again', doctor: {} }).ok).toBe(false);       // only answered once
});

test('the doctor cannot answer "not an emergency" after he acknowledged it', () => {
  const alert = patientReport();
  advanceEmergencyStatus(alert.id, { name: 'Dr. Mena' });
  expect(declineEmergency(alert.id, { advice: 'Rest', doctor: {} }).ok).toBe(false);
});

test('the doctor moves the alert through every status, storing time and user', () => {
  const { alert } = addEmergencyAlert({ type: 'Near drowning', location: 'Main pool', reportedBy: 'Nurse Mona Ali', reporterRole: 'nurse' });
  const doctor = { name: 'Dr. Mena' };
  expect(advanceEmergencyStatus(alert.id, doctor).status).toBe('Acknowledged');
  expect(advanceEmergencyStatus(alert.id, doctor).status).toBe('On the Way');
  const done = advanceEmergencyStatus(alert.id, doctor);
  expect(done.status).toBe('Completed');
  expect(done.history.map((h) => h.status)).toEqual(['Sent', 'Acknowledged', 'On the Way', 'Completed']);
  expect(done.history[3].by).toBe('Dr. Mena');
  // completed stays completed and is never deleted
  expect(advanceEmergencyStatus(alert.id, doctor).status).toBe('Completed');
  expect(getEmergencyAlerts().some((a) => a.id === alert.id)).toBe(true);
});

test('the photo is optional for everyone, but when sent it must be an image', () => {
  const report = { type: 'Chest pain', location: 'Main pool' };
  expect(addEmergencyAlert({ ...report, reporterRole: 'patient', reporterPatientId: 1 }).ok).toBe(true);
  expect(addEmergencyAlert({ ...report, reporterRole: 'guest', photo: 'not a photo' }))
    .toEqual({ ok: false, message: 'The photo must be an image.' });
  expect(addEmergencyAlert({ ...report, reporterRole: 'guest', photo: PHOTO }).alert.photo).toBe(PHOTO);
  expect(addEmergencyAlert({ ...report, reporterRole: 'nurse' }).ok).toBe(true);
});

// ---------- Backend on: the database is the source ----------
describe('with the backend', () => {
  const PHOTO_URL = 'data:image/png;base64,iVBORw0KGgo=';
  const fromDatabase = {
    id: 5, type: 'Sunburn', location: 'Sunrise Resort room 214', description: null, phone: null, photo: PHOTO_URL,
    reporterRole: 'PATIENT', reportedByPatient: true, reportedBy: 'Anna Müller', reporterPatientId: 1,
    status: 'SENT', nurseAdvice: null, createdAt: '2026-12-04T10:15:00', reviewedAt: null,
    acknowledgedAt: null, onTheWayAt: null, completedAt: null,
  };
  let api;
  afterEach(() => api.stop());

  test('syncEmergencies loads the reports with status in words and the history from the times', async () => {
    api = fakeBackend({ 'GET /api/emergencies': [{ ...fromDatabase, status: 'ACKNOWLEDGED', reviewedAt: '2026-12-04T10:17:00', acknowledgedAt: '2026-12-04T10:20:00' }] });
    await syncEmergencies('nurse');
    const [alert] = getEmergencyAlerts();
    expect(alert).toEqual(expect.objectContaining({ id: 5, status: 'Acknowledged', sentBy: 'Anna Müller', reporterPatientId: 1, date: '2026-12-04', time: '10:15' }));
    expect(alert.history.map((h) => h.status)).toEqual(['Sent', 'Acknowledged']);
  });

  test('a patient report is sent to the database; if that fails nothing is kept and she is told to call', async () => {
    api = fakeBackend({ 'POST /api/emergencies': fromDatabase });
    const data = { type: 'Sunburn', location: 'Sunrise Resort room 214', photo: PHOTO_URL, reportedBy: 'Anna Müller', reporterRole: 'patient', reporterPatientId: 1 };
    expect((await reportEmergency(data)).alert.status).toBe('Sent'); // an old PENDING_REVIEW row is shown as Sent
    api.stop();

    localStorage.clear();
    api = fakeBackend({ 'POST /api/emergencies': { status: 500, message: 'Server error' } });
    const failed = await reportEmergency(data);
    expect(failed.ok).toBe(false);
    expect(failed.message).toMatch(/call the clinic/);
    expect(getReportsOfPatient(1)).toEqual([]);
  });

  test('a guest without an account uses /public without a token; the doctor declines with advice', async () => {
    api = fakeBackend({
      'POST /api/emergencies/public': { ...fromDatabase, reporterRole: 'GUEST', reportedBy: 'Guest', reporterPatientId: null },
      'PATCH /api/emergencies/5/decline': { ...fromDatabase, status: 'DECLINED', nurseAdvice: 'Use after-sun cream.', reviewedAt: '2026-12-04T10:30:00' },
    });
    await reportEmergency({ type: 'Sunburn', location: 'Pool', photo: PHOTO_URL, reporterRole: 'guest' });
    expect(api.calls[0].path).toBe('/api/emergencies/public');
    expect((await declineReport(5, { advice: '' })).message).toMatch(/write what the patient should do/i);
    const result = await declineReport(5, { advice: 'Use after-sun cream.' });
    expect(result.alert).toEqual(expect.objectContaining({ status: 'Declined', nurseAdvice: 'Use after-sun cream.' }));
    expect(result.alert.history.map((h) => h.status)).toEqual(['Sent', 'Not an emergency – answered by the doctor']);
    expect(api.calls[1]).toEqual(expect.objectContaining({ method: 'PATCH', body: { advice: 'Use after-sun cream.' } }));
  });

  test('the doctor moves an alert forward through /advance', async () => {
    api = fakeBackend({ 'PATCH /api/emergencies/5/advance': { ...fromDatabase, status: 'ON_THE_WAY' } });
    expect((await advanceReport(5, { name: 'Dr. Karim' })).alert.status).toBe('On the Way');
  });
});
