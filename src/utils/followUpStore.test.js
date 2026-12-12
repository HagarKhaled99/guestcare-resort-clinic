import { localISO } from './dates';
import {
  addFollowUp, requestAppointment, confirmRequest, declineRequest, markMissed, reschedule,
  completeFollowUp, displayStatus, getFreeSlots, getFollowUp, getFollowUps, clinicSlots,
  undoMissed, rebookMissed, getMissedToRebook,
} from './followUpStore';
import { todayISO } from '../data/mockData';

const inDays = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return localISO(d);
};

beforeEach(() => localStorage.clear());

test('old "Pending" data is read as Upcoming', () => {
  expect(getFollowUps().every((f) => f.status !== 'Pending')).toBe(true);
});

test('no double booking: the same date and time is refused', () => {
  const day = inDays(10);
  expect(addFollowUp({ patientId: 1, date: day, time: '10:00', reason: 'Check' }).ok).toBe(true);
  const second = addFollowUp({ patientId: 2, date: day, time: '10:00', reason: 'Other' });
  expect(second.ok).toBe(false);
  expect(second.message).toMatch(/already booked/);
});

test('overdue and today are calculated, not stored', () => {
  const { followUp } = addFollowUp({ patientId: 1, date: inDays(-2), time: '18:00', reason: 'Old' });
  expect(followUp.status).toBe('Upcoming');
  expect(displayStatus(followUp)).toBe('Overdue');
  expect(displayStatus({ status: 'Upcoming', date: todayISO() })).toBe('Today');
});

test('patient booking: Requested -> nurse confirms -> Upcoming', () => {
  const day = inDays(5);
  const { followUp } = requestAppointment({ patientId: 1, date: day, time: '09:30', reason: 'Sunburn' });
  expect(followUp.status).toBe('Requested');
  expect(followUp.source).toBe('PATIENT_BOOKING');
  expect(confirmRequest(followUp.id).followUp.status).toBe('Upcoming');
});

test('patients can only book clinic slots in the future', () => {
  expect(requestAppointment({ patientId: 1, date: inDays(5), time: '22:15', reason: 'x' }).ok).toBe(false);
  expect(requestAppointment({ patientId: 1, date: inDays(-1), time: '09:00', reason: 'x' }).ok).toBe(false);
});

test('a declined request frees the slot', () => {
  const day = inDays(7);
  const { followUp } = requestAppointment({ patientId: 1, date: day, time: '10:00', reason: 'Rash' });
  expect(getFreeSlots(day)).not.toContain('10:00');
  declineRequest(followUp.id);
  expect(getFreeSlots(day)).toContain('10:00');
  expect(getFreeSlots(day)).toHaveLength(clinicSlots().length);
});

test('mark missed, reschedule and start visit', () => {
  const day = inDays(3);
  const a = addFollowUp({ patientId: 1, date: day, time: '09:00', reason: 'A' }).followUp;
  const b = addFollowUp({ patientId: 2, date: day, time: '09:30', reason: 'B' }).followUp;

  expect(reschedule(b.id, day, '09:00').ok).toBe(false);          // taken by A
  expect(reschedule(b.id, inDays(-1), '10:30').message).toMatch(/past/); // never to a day that is over
  expect(reschedule(b.id, day, '12:00').message).toMatch(/clinic hours/); // the doctor is not working at noon
  expect(reschedule(b.id, day, '10:30').followUp.time).toBe('10:30');

  expect(markMissed(a.id).followUp.status).toBe('Missed');
  expect(completeFollowUp(b.id, 42).followUp.status).toBe('Completed');
  expect(getFollowUp(b.id).visitEncounterId).toBe(42);
});

test('a missed appointment: staff undo it or move it – it is upcoming again', () => {
  const { followUp } = addFollowUp({ patientId: 1, date: inDays(-2), time: '19:00', reason: 'Wound check' });
  markMissed(followUp.id);
  expect(undoMissed(followUp.id).followUp.status).toBe('Upcoming');

  markMissed(followUp.id);
  const moved = reschedule(followUp.id, inDays(5), '10:30');
  expect(moved.followUp).toEqual(expect.objectContaining({ status: 'Upcoming', date: inDays(5), time: '10:30' }));
});

test('the patient books a missed appointment again – once; it stays missed for the statistics', () => {
  const { followUp } = addFollowUp({ patientId: 1, date: inDays(-3), time: '09:30', reason: 'Dressing change' });
  markMissed(followUp.id);
  expect(getMissedToRebook(1).map((f) => f.id)).toEqual([followUp.id]);

  const again = rebookMissed(followUp.id, { date: inDays(2), time: '10:30' });
  expect(again.followUp).toEqual(expect.objectContaining({ status: 'Requested', reason: 'Dressing change', time: '10:30' }));
  expect(getFollowUp(followUp.id)).toEqual(expect.objectContaining({ status: 'Missed', rebookedAs: again.followUp.id }));
  expect(getMissedToRebook(1)).toEqual([]);
  expect(rebookMissed(followUp.id, { date: inDays(2), time: '19:30' }).ok).toBe(false);
  expect(undoMissed(followUp.id).ok).toBe(false); // already booked again by the patient
});
