import { buildSchedule, daysOf, firstToOpen, followUpBlockStatus, layoutDay, nowPosition, visibleHours, weekStart } from './schedule';
import { formatTime12, hourLabel12 } from '../../utils/dates';

const NOW = new Date(2026, 11, 9, 11, 0); // Wednesday 9 Dec 2026, 11:00

test('the week starts on Monday and has 7 days; the day view has one', () => {
  expect(weekStart('2026-12-09')).toBe('2026-12-07');
  expect(weekStart('2026-12-13')).toBe('2026-12-07'); // Sunday belongs to the week before
  expect(daysOf('week', '2026-12-09')).toHaveLength(7);
  expect(daysOf('day', '2026-12-09')).toEqual(['2026-12-09']);
});

test('follow-up statuses become the schedule colours', () => {
  const f = (status, date, time = '10:00') => ({ status, date, time });
  expect(followUpBlockStatus(f('Upcoming', '2026-12-09', '10:30'), NOW)).toBe('Late'); // 30 min ago
  expect(followUpBlockStatus(f('Upcoming', '2026-12-09', '10:50'), NOW)).toBe('Waiting'); // within 15 min
  expect(followUpBlockStatus(f('Upcoming', '2026-12-08'), NOW)).toBe('Late');
  expect(followUpBlockStatus(f('Upcoming', '2026-12-10'), NOW)).toBe('Waiting');
  expect(followUpBlockStatus(f('Requested', '2026-12-10'), NOW)).toBe('Requested');
  expect(followUpBlockStatus(f('Completed', '2026-12-08'), NOW)).toBe('Done');
  expect(followUpBlockStatus(f('Missed', '2026-12-08'), NOW)).toBe('Missed');
  expect(followUpBlockStatus(f('Declined', '2026-12-10'), NOW)).toBeNull();
});

test('a seen follow-up shows once (as the visit), declined ones not at all', () => {
  const blocks = buildSchedule({
    followUps: [
      { id: 1, patientId: 1, date: '2026-12-08', time: '10:00', status: 'Completed', reason: 'Check' },
      { id: 2, patientId: 2, date: '2026-12-10', time: '09:00', status: 'Declined', reason: 'No' },
      { id: 3, patientId: 3, date: '2026-12-20', time: '09:00', status: 'Upcoming', reason: 'Next week' },
    ],
    encounters: [{ id: 7, patientId: 1, date: '2026-12-08', time: '10:05', complaint: 'Check', status: 'Completed', followUpId: 1 }],
    from: '2026-12-07', to: '2026-12-13', now: NOW,
  });
  expect(blocks.map((b) => [b.key, b.status])).toEqual([['e7', 'Done']]);
});

test('blocks at the same time stand side by side; a late visit gets its own row at its real time', () => {
  const blocks = [{ key: 'a', time: '09:00' }, { key: 'b', time: '09:00' }, { key: 'c', time: '18:57' }, { key: 'd', time: '20:07' }];
  const range = visibleHours(blocks);
  expect(range).toEqual({ start: 8, end: 21 }); // the clinic day, made longer for the evening visits
  const [a, b, c, d] = layoutDay(blocks, range);
  expect([a.lane, a.lanes, b.lane, b.lanes]).toEqual([0, 2, 1, 2]);
  // 18:57 and 20:07 do not overlap: one lane each, at different heights (never squeezed to the edge)
  expect([c.lanes, d.lanes]).toEqual([1, 1]);
  expect(c.top).toBeCloseTo(((18 * 60 + 57 - 8 * 60) / (13 * 60)) * 100);
  expect(d.top).toBeGreaterThan(c.top + c.height);
});

test('the shown hours always hold the current time', () => {
  expect(visibleHours([], new Date(2026, 11, 9, 3, 0))).toEqual({ start: 3, end: 17 });
  expect(visibleHours([], new Date(2026, 11, 9, 22, 40))).toEqual({ start: 8, end: 23 });
  expect(visibleHours([], null)).toEqual({ start: 8, end: 17 });
  const night = { start: 3, end: 17 };
  expect(nowPosition(new Date(2026, 11, 9, 3, 0), night)).toBe(0); // 3:00 -> the line is at the 3 AM row
  expect(nowPosition(new Date(2026, 11, 9, 10, 0), night)).toBe(50);
});

test('times are shown on the 12-hour clock', () => {
  expect(formatTime12('18:57')).toBe('6:57 PM');
  expect(formatTime12('09:05')).toBe('9:05 AM');
  expect(formatTime12('00:30')).toBe('12:30 AM');
  expect(formatTime12('12:00')).toBe('12:00 PM');
  expect(formatTime12('')).toBe('');
  expect([0, 9, 12, 15, 24].map(hourLabel12)).toEqual(['12 AM', '9 AM', '12 PM', '3 PM', '12 AM']);
});

test('the now line and the first visit to open', () => {
  expect(nowPosition(new Date(2026, 11, 9, 12, 30))).toBe(50);
  expect(nowPosition(new Date(2026, 11, 9, 19, 0))).toBeNull();
  const blocks = [
    { key: 'd', date: '2026-12-09', status: 'Done' },
    { key: 'w', date: '2026-12-09', status: 'Waiting' },
    { key: 'l', date: '2026-12-09', status: 'Late' },
  ];
  expect(firstToOpen(blocks, '2026-12-09').key).toBe('l');
  expect(firstToOpen([], '2026-12-09')).toBeNull();
});

test('the grid follows the clinic hours: closed hours are grey, visits outside them are emergencies', async () => {
  const { clinicPeriods, clinicDay, closedBands, inClinicHours } = await import('./schedule');
  const periods = clinicPeriods({ morningStart: '09:00', morningEnd: '11:00', eveningStart: '18:00', eveningEnd: '20:00' });
  expect(clinicDay(periods)).toEqual({ start: 9, end: 20 });
  const bands = closedBands({ start: 9, end: 20 }, periods);
  expect(bands).toHaveLength(1);
  expect(bands[0]).toEqual(expect.objectContaining({ from: 11 * 60, to: 18 * 60 }));
  expect(bands[0].top).toBeCloseTo((2 / 11) * 100);
  expect(['09:00', '10:30', '18:00', '19:30'].every((t) => inClinicHours(t, periods))).toBe(true);
  expect(['11:00', '12:10', '15:20', '20:15'].some((t) => inClinicHours(t, periods))).toBe(false);
  // an emergency at night makes the grid longer; the hours outside the clinic day are grey too
  expect(closedBands({ start: 7, end: 21 }, periods).map((b) => [b.from / 60, b.to / 60])).toEqual([[7, 9], [11, 18], [20, 21]]);
});
