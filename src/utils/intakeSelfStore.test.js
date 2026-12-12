import { listIntakeToReview, submitOwnIntake, verifyIntake } from './intakeSelfStore';
import { getPatient } from './patientStore';
import { QUESTION_COUNT } from '../pages/PatientIntakeForm/intakeRules';
import { clinicSlots, hoursText, saveClinicSettings } from './clinicSettings';

beforeEach(() => localStorage.clear());

const allNo = () => Object.fromEntries(Array.from({ length: QUESTION_COUNT }, (_, i) => [i, 'no']));

test('a patient-filled intake form waits for review before it changes the record', async () => {
  const before = getPatient(2).allergies;
  expect((await submitOwnIntake({ patientId: 2, language: 'ru', sex: 'male', answers: {}, details: {} })).ok).toBe(false);
  const answers = { ...allNo(), 14: 'yes' };
  expect((await submitOwnIntake({ patientId: 2, language: 'ru', sex: 'male', answers, details: {} })).ok).toBe(true);
  expect(getPatient(2).allergies).toBe(before); // not yet: the clinic checks it first

  const [form] = await listIntakeToReview();
  expect(form.allergies).toBe('Penicillin / antibiotics');
  expect(form.warnings[0]).toMatch(/Allergy reported/);
  expect((await verifyIntake(form.id)).ok).toBe(true);
  expect(getPatient(2).allergies).toBe('Penicillin / antibiotics');
  expect(await listIntakeToReview()).toEqual([]);
});

test('clinic hours: two periods give the bookable slots, wrong hours are refused', async () => {
  expect(clinicSlots()).toEqual(['09:00', '09:30', '10:00', '10:30', '18:00', '18:30', '19:00', '19:30']);
  expect(hoursText()).toBe('9:00 AM – 11:00 AM · 6:00 PM – 8:00 PM');
  const base = { doctorName: 'Dr. Mena', doctorPhone: '+20 1000000001', morningStart: '08:00', morningEnd: '10:00' };
  expect((await saveClinicSettings({ ...base, eveningStart: '09:30', eveningEnd: '12:00' })).message).toMatch(/after the first/);
  expect((await saveClinicSettings({ ...base, eveningStart: '', eveningEnd: '' })).ok).toBe(true);
  expect(clinicSlots()).toEqual(['08:00', '08:30', '09:00', '09:30']);
});
