import { buildMonthlyStats } from '../pages/Statistics/statisticsUtils';
import { loadMonthlyStats } from './statisticsStore';
import fakeBackend from './fakeBackend';

const patients = [
  { id: 1, name: 'Anna Müller', nationality: 'German', placeOfStay: 'Sunrise Resort', room: '214', patientType: 'Guest' },
  { id: 2, name: 'Omar Ali', nationality: 'Egyptian', placeOfStay: 'Staff housing', patientType: 'Staff' },
];
const encounters = [
  { patientId: 1, date: '2026-12-03', classification: 'Respiratory', diagnosis: 'secret' },
  { patientId: 1, date: '2026-12-03', classification: 'Heat-related' },
  { patientId: 2, date: '2026-12-10', classification: 'Respiratory' },
  { patientId: 2, date: '2026-11-30', classification: 'Respiratory' },
];

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });

test('one report for the clinic and the hotels: counts per day and per place, never names or rooms', () => {
  const s = buildMonthlyStats('2026-12', { encounters, patients, followUps: [], emergencies: [{ date: '2026-12-05' }] }, 'SR');
  expect(s.totalCases).toBe(3);
  expect(s.patientsSeen).toBe(2);
  expect(s.casesPerDay).toEqual([{ date: '2026-12-03', count: 2 }, { date: '2026-12-10', count: 1 }]);
  expect(s.byPlaceOfStay[0]).toEqual({ label: 'Sunrise Resort', count: 2, percent: 66.7 });
  expect(s.ownHotel).toBe('Sunrise Resort');
  expect(s.ownHotelCases).toBe(2);
  expect(s.emergencies).toBe(1);
  expect(JSON.stringify(s)).not.toMatch(/Anna|214|secret/);
  // the clinic gets the same figures, only without the own-hotel part
  const clinic = buildMonthlyStats('2026-12', { encounters, patients, followUps: [], emergencies: [{ date: '2026-12-05' }] });
  expect({ ...clinic, ownHotel: s.ownHotel, ownHotelCases: s.ownHotelCases, ownHotelByClassification: s.ownHotelByClassification }).toEqual(s);
});

describe('with the backend: the figures come from the database', () => {
  const fromDatabase = {
    month: '2026-12', title: 'December 2026 Clinic Report', totalCases: 19, patientsSeen: 15,
    byClassification: [{ label: 'Injury / Trauma', count: 6, percent: 31.6 }], byNationality: [],
    byPlaceOfStay: [{ label: 'Coral Bay Hotel', count: 6, percent: 31.6 }],
    byPatientType: [{ label: 'GUEST', count: 15, percent: 78.9 }, { label: 'STAFF', count: 4, percent: 21.1 }],
    casesPerDay: [{ date: '2026-12-10', count: 4 }], followUpsCompleted: 5, followUpsMissed: 2, emergencies: 9,
    topMedicines: [{ label: 'Paracetamol 500mg', count: 30, percent: 40.0 }], ownHotel: null, ownHotelCases: null, ownHotelByClassification: [],
  };
  let api;
  afterEach(() => api.stop());

  test('the doctor loads /api/statistics/monthly – not the visits kept in the browser', async () => {
    sessionStorage.setItem('resortClinicUser', JSON.stringify({ username: 'doctor', role: 'doctor' }));
    api = fakeBackend({ 'GET /api/statistics/monthly': fromDatabase });
    const s = await loadMonthlyStats('2026-12');
    expect(api.calls[0].path).toBe('/api/statistics/monthly?month=2026-12');
    expect(s.totalCases).toBe(19);
    expect(s.emergencies).toBe(9);
    expect(s.byPatientType[0]).toEqual({ label: 'Guest', count: 15, percent: 78.9 });
  });

  test('a hotel loads /api/hotel/statistics – the same report', async () => {
    sessionStorage.setItem('resortClinicUser', JSON.stringify({ username: 'hotel', role: 'hotel' }));
    api = fakeBackend({ 'GET /api/hotel/statistics': fromDatabase });
    const s = await loadMonthlyStats('2026-12');
    expect(api.calls[0].path).toBe('/api/hotel/statistics?month=2026-12');
    expect(s.totalCases).toBe(19);
    expect(s.topMedicines[0].label).toBe('Paracetamol 500mg');
  });

  test('no connection: null (the page says so instead of showing wrong numbers)', async () => {
    sessionStorage.setItem('resortClinicUser', JSON.stringify({ username: 'doctor', role: 'doctor' }));
    api = fakeBackend({});
    expect(await loadMonthlyStats('2026-12')).toBeNull();
  });
});
