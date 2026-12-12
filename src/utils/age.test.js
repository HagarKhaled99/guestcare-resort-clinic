import { ageFromDob, formatAge, isFutureDate } from './age';

const today = new Date(2026, 10, 30); // 30 November 2026

test('counts whole years', () => {
  expect(ageFromDob('1992-03-14', today)).toBe(34);
});

test('is one less before the birthday in this year', () => {
  expect(ageFromDob('1990-12-01', today)).toBe(35);
  expect(ageFromDob('1990-11-30', today)).toBe(36);
});

test('returns empty for a missing or invalid date', () => {
  expect(ageFromDob('', today)).toBe('');
  expect(ageFromDob('not a date', today)).toBe('');
});

test('formats for display', () => {
  expect(formatAge('2025-11-01', today)).toBe('1 year');
  expect(formatAge('2017-06-18', today)).toBe('9 years');
  expect(formatAge('', today)).toBe('-');
});

test('recognises dates in the future', () => {
  expect(isFutureDate('2026-12-01', today)).toBe(true);
  expect(isFutureDate('2026-11-30', today)).toBe(false);
});
