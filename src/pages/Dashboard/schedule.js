// =============================================================
//  Schedule of the dashboard (owner: Hagar): one list of blocks for the week/day grid,
//  built from the SAME stores as the other pages – follow-ups (planned) and encounters (seen).
//  Pure functions, so the rules are easy to test.
// =============================================================
import { localISO } from '../../utils/dates';

export const DAY_START = 8; // 08:00
export const DAY_END = 17; // 17:00
export const SLOT_MINUTES = 30;
export const LATE_AFTER_MINUTES = 15; // a planned visit is "Late" 15 minutes after its time

export const LEGEND = ['Waiting', 'In visit', 'Late', 'Done', 'Requested', 'Missed'];

export const toMinutes = (time) => {
  const [h, m] = String(time || '00:00').split(':').map(Number);
  return h * 60 + (m || 0);
};

const atNoon = (iso) => new Date(`${iso}T12:00:00`);

export function addDaysISO(iso, n) {
  const d = atNoon(iso);
  d.setDate(d.getDate() + n);
  return localISO(d);
}

/** Monday of the week of the date. */
export function weekStart(iso) {
  const day = atNoon(iso).getDay(); // 0 = Sunday
  return addDaysISO(iso, day === 0 ? -6 : 1 - day);
}

/** The days the grid shows: 7 days from Monday, or the one day. */
export const daysOf = (view, anchor) =>
  view === 'day' ? [anchor] : Array.from({ length: 7 }, (_, i) => addDaysISO(weekStart(anchor), i));

/** Follow-up status -> the status of the block (Upcoming becomes Waiting or Late). */
export function followUpBlockStatus(f, now = new Date()) {
  if (f.status === 'Requested') return 'Requested';
  if (f.status === 'Completed') return 'Done';
  if (f.status === 'Missed') return 'Missed';
  if (f.status !== 'Upcoming') return null; // Declined: not on the schedule
  const today = localISO(now);
  if (f.date < today) return 'Late';
  if (f.date === today && toMinutes(f.time) + LATE_AFTER_MINUTES < now.getHours() * 60 + now.getMinutes()) return 'Late';
  return 'Waiting';
}

const ENCOUNTER_STATUS = { Completed: 'Done', 'In progress': 'In visit', Waiting: 'Waiting' };

/**
 * The blocks between two dates (inclusive). A follow-up that was seen (Completed with its visit)
 * shows once – as the visit that happened, not twice.
 */
export function buildSchedule({ followUps, encounters, from, to, now = new Date() }) {
  const inRange = (d) => d >= from && d <= to;
  const seenFollowUps = new Set(encounters.map((e) => e.followUpId).filter(Boolean).map(String));

  const planned = followUps
    .filter((f) => inRange(f.date) && !(f.status === 'Completed' && seenFollowUps.has(String(f.id))))
    .map((f) => ({ f, status: followUpBlockStatus(f, now) }))
    .filter(({ status }) => status)
    .map(({ f, status }) => ({
      key: `f${f.id}`, kind: 'followUp', id: f.id, patientId: f.patientId, date: f.date, time: f.time,
      reason: f.reason, status, source: f.source,
    }));

  const seen = encounters
    .filter((e) => inRange(e.date))
    .map((e) => ({
      key: `e${e.id}`, kind: 'visit', id: e.id, patientId: e.patientId, date: e.date, time: e.time,
      reason: e.complaint, status: ENCOUNTER_STATUS[e.status] || 'Done', followUpId: e.followUpId ?? null,
    }));

  return [...planned, ...seen].sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
}

/**
 * The hours the grid shows: the clinic day (08:00–17:00), made longer when a visit is earlier or later
 * (an emergency visit at 20:07 gets its own real row, it is never squeezed to the edge) and – when
 * today is on screen – long enough to hold the current time, so the "Now" line is always at the real time.
 * Every day column uses the same hours, so one row is the same time in all columns.
 */
export function visibleHours(blocks, now = null, base = { start: DAY_START, end: DAY_END }) {
  let start = base.start;
  let end = base.end;
  blocks.forEach((b) => {
    const m = toMinutes(b.time);
    start = Math.min(start, Math.floor(m / 60));
    end = Math.max(end, Math.ceil((m + SLOT_MINUTES) / 60));
  });
  if (now) {
    start = Math.min(start, now.getHours());
    end = Math.max(end, now.getHours() + 1);
  }
  return { start, end: Math.min(end, 24) };
}

/**
 * Where a block sits in its day column: top and height in % of the shown hours, and a lane so that
 * only blocks that really overlap in time stand side by side.
 */
export function layoutDay(blocks, range = { start: DAY_START, end: DAY_END }) {
  const span = (range.end - range.start) * 60;
  const placed = blocks
    .map((b) => {
      const start = Math.min(Math.max(toMinutes(b.time) - range.start * 60, 0), span - SLOT_MINUTES);
      return { ...b, start, end: start + SLOT_MINUTES };
    })
    .sort((a, b) => a.start - b.start);
  const laneEnds = [];
  placed.forEach((b) => {
    const lane = laneEnds.findIndex((end) => end <= b.start);
    b.lane = lane < 0 ? laneEnds.length : lane;
    laneEnds[b.lane] = b.end;
  });
  return placed.map((b) => {
    const lanes = 1 + Math.max(...placed.filter((o) => o.start < b.end && b.start < o.end).map((o) => o.lane));
    return { ...b, top: (b.start / span) * 100, height: (SLOT_MINUTES / span) * 100, lane: b.lane, lanes };
  });
}

/** Where the "Now" line sits (in % of the shown hours), or null when the time is not in them. */
export function nowPosition(now = new Date(), range = { start: DAY_START, end: DAY_END }) {
  const minutes = now.getHours() * 60 + now.getMinutes() - range.start * 60;
  const span = (range.end - range.start) * 60;
  return minutes < 0 || minutes > span ? null : (minutes / span) * 100;
}

/** The block to open first: the next one that still needs the doctor today, else the first of today. */
export function firstToOpen(blocks, today) {
  const todays = blocks.filter((b) => b.date === today);
  const order = ['In visit', 'Late', 'Waiting', 'Requested'];
  for (const status of order) {
    const found = todays.find((b) => b.status === status);
    if (found) return found;
  }
  return todays[0] || null;
}

// ----- Clinic hours (clinic_settings): the doctor works in one or two periods, e.g. 09:00–11:00 and 18:00–20:00 -----

/** [[fromMinutes, toMinutes], …] of the clinic settings. */
export function clinicPeriods(settings) {
  return [[settings.morningStart, settings.morningEnd], [settings.eveningStart, settings.eveningEnd]]
    .filter(([a, b]) => a && b).map(([a, b]) => [toMinutes(a), toMinutes(b)]);
}

/** The grid hours of a normal day: from the first opening hour to the last closing hour. */
export function clinicDay(periods) {
  if (!periods.length) return { start: DAY_START, end: DAY_END };
  return { start: Math.floor(periods[0][0] / 60), end: Math.ceil(periods[periods.length - 1][1] / 60) };
}

/** Is this time inside the clinic hours? (Outside = an emergency visit, the doctor was called.) */
export const inClinicHours = (time, periods) => {
  const m = toMinutes(time);
  return periods.some(([a, b]) => m >= a && m < b);
};

/** The closed parts of the shown hours as { top, height } in % – drawn grey in every day column. */
export function closedBands(range, periods) {
  const from = range.start * 60;
  const to = range.end * 60;
  const span = to - from;
  const bands = [];
  let cursor = from;
  [...periods].sort((a, b) => a[0] - b[0]).forEach(([a, b]) => {
    if (a > cursor) bands.push([cursor, Math.min(a, to)]);
    cursor = Math.max(cursor, b);
  });
  if (cursor < to) bands.push([cursor, to]);
  return bands.filter(([a, b]) => b > a && a < to)
    .map(([a, b]) => ({ top: ((a - from) / span) * 100, height: ((b - a) / span) * 100, from: a, to: b }));
}
