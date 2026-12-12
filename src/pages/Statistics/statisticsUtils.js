import { localISO } from '../../utils/dates';
import { HOTELS } from '../../utils/hotel';

// Monthly statistics (owner: Marvey). Pure functions: easy to test, same rules as the backend
// (StatisticsService: GET /api/statistics/monthly for the doctor, GET /api/hotel/statistics for the hotels –
// one calculation, so the clinic and the hotels always see the same numbers). Only used in demo mode;
// with the backend on, the pages load the report from the database (loadMonthlyStats).

/** Percentage = cases in a group ÷ total cases × 100, rounded to one decimal. */
export function percent(part, total) {
  if (!total) return 0;
  return Math.round((part * 1000) / total) / 10;
}

/** [{ label, count, percent }] sorted by count (largest first), then label. */
export function groupCount(items, keyOf, total = items.length) {
  const counts = new Map();
  items.forEach((item) => {
    const key = keyOf(item) || 'Unknown';
    counts.set(key, (counts.get(key) || 0) + 1);
  });
  return [...counts.entries()]
    .map(([label, count]) => ({ label, count, percent: percent(count, total) }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

/** "2026-11" -> "November 2026 Clinic Report" */
export function reportTitle(month) {
  const [year, m] = month.split('-').map(Number);
  const name = new Date(year, m - 1, 1).toLocaleDateString('en-GB', { month: 'long' });
  return `${name} ${year} Clinic Report`;
}

export const currentMonth = () => localISO().slice(0, 7);

/**
 * month: "2026-11"
 * data: { encounters, patients, followUps, emergencies } – straight from the shared stores.
 * hotelCode: a hotel reception (SR/CB/DR) also gets its own guests' figures; null otherwise.
 */
export function buildMonthlyStats(month, { encounters, patients, followUps, emergencies }, hotelCode = null) {
  const inMonth = (date) => (date || '').startsWith(month);
  const cases = encounters.filter((e) => inMonth(e.date));
  const patientOf = (e) => patients.find((p) => String(p.id) === String(e.patientId)) || {};
  const total = cases.length;

  const prescriptions = cases.flatMap((e) => e.prescriptions || []);
  const unitsByMedicine = new Map();
  prescriptions.forEach((p) => unitsByMedicine.set(p.name, (unitsByMedicine.get(p.name) || 0) + Number(p.quantity)));
  const totalUnits = [...unitsByMedicine.values()].reduce((a, b) => a + b, 0);
  const topMedicines = [...unitsByMedicine.entries()]
    .map(([label, count]) => ({ label, count, percent: percent(count, totalUnits) }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, 5);

  const monthFollowUps = followUps.filter((f) => inMonth(f.date));
  const perDay = new Map();
  cases.forEach((e) => perDay.set(e.date.slice(0, 10), (perDay.get(e.date.slice(0, 10)) || 0) + 1));
  const ownHotel = hotelCode ? HOTELS[hotelCode] || null : null;
  const ownCases = ownHotel ? cases.filter((e) => patientOf(e).placeOfStay === ownHotel) : [];

  return {
    month,
    title: reportTitle(month),
    totalCases: total,
    patientsSeen: new Set(cases.map((e) => String(e.patientId))).size,
    byClassification: groupCount(cases, (e) => e.classification, total),
    byNationality: groupCount(cases, (e) => patientOf(e).nationality, total),
    // the hotel / place only, never the room: a room with one visit would point to one guest
    byPlaceOfStay: groupCount(cases, (e) => patientOf(e).placeOfStay, total),
    byPatientType: groupCount(cases, (e) => patientOf(e).patientType || 'Guest', total),
    followUpsCompleted: monthFollowUps.filter((f) => f.status === 'Completed').length,
    followUpsMissed: monthFollowUps.filter((f) => f.status === 'Missed').length,
    emergencies: emergencies.filter((a) => inMonth(a.date)).length,
    topMedicines,
    casesPerDay: [...perDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, count]) => ({ date, count })),
    ownHotel,
    ownHotelCases: ownHotel ? ownCases.length : null,
    ownHotelByClassification: ownHotel ? groupCount(ownCases, (e) => e.classification, ownCases.length) : [],
  };
}

const TYPE_LABEL = { GUEST: 'Guest', STAFF: 'Staff', NON_GUEST: 'Non-guest' };
const numbered = (groups) => (groups || []).map((g) => ({ ...g, percent: Number(g.percent) }));

/** The report from the database (StatisticsService) in the shape the pages draw. */
export function reportFromApi(r) {
  return {
    ...r,
    title: reportTitle(r.month),
    byClassification: numbered(r.byClassification),
    byNationality: numbered(r.byNationality),
    byPlaceOfStay: numbered(r.byPlaceOfStay),
    byPatientType: numbered(r.byPatientType).map((g) => ({ ...g, label: TYPE_LABEL[g.label] || g.label })),
    topMedicines: numbered(r.topMedicines),
    casesPerDay: r.casesPerDay || [],
    ownHotel: r.ownHotel ?? null,
    ownHotelCases: r.ownHotelCases ?? null,
    ownHotelByClassification: numbered(r.ownHotelByClassification),
  };
}
