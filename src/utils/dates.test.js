import { localISO, localISOInDays } from './dates';

test('the day is the local day, also just after midnight', () => {
  const justAfterMidnight = new Date(2026, 11, 5, 0, 9); // 5 December 00:09 local time
  expect(localISO(justAfterMidnight)).toBe('2026-12-05');
  expect(localISOInDays(-1, justAfterMidnight)).toBe('2026-12-04');
  expect(localISOInDays(30, new Date(2026, 11, 5, 23, 59))).toBe('2027-01-04');
});
