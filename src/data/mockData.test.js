import { followUps, visits } from './mockData';
import { clinicSlots } from '../utils/clinicSettings';

// The demo data (no backend) follows the doctor's real day, like the database demo data (V902, DemoDataTests).
const minutes = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const active = followUps.filter((f) => ['Requested', 'Upcoming', 'Completed'].includes(f.status || 'Upcoming'));

test('every booking is in a clinic slot and no slot is booked twice', () => {
  followUps.forEach((f) => expect(clinicSlots()).toContain(f.time));
  const keys = active.map((f) => `${f.date} ${f.time}`);
  expect(new Set(keys).size).toBe(keys.length);
});

test('a walk-in visit never falls into the slot of a booking on the same day', () => {
  const clashes = visits.filter((v) => !v.followUpId).filter((v) => active.some((f) => f.date === v.date
    && minutes(v.time) >= minutes(f.time) && minutes(v.time) < minutes(f.time) + 30));
  expect(clashes).toEqual([]);
});
